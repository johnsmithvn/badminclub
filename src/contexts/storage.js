// Điểm chạm mạng DUY NHẤT của app. Đọc/ghi Supabase cho MỘT CLB.
//
// Cách hoạt động:
//   load(clubId)  → select toàn bộ bảng của CLB → dbmap.toDb() → state `db`
//   save(db)      → dbmap.toRows() → so với ảnh chụp lần đồng bộ trước (dbmap.diff)
//                   → chỉ ghi/xoá đúng những dòng đã đổi
//
// Nhờ vậy 78 action trong appActions.js vẫn ghi state đồng bộ như cũ, UI phản hồi tức thì,
// còn việc xuống DB chạy nền sau `sync.debounceMs`. Đổi lại: hai người sửa CÙNG một dòng
// thì người ghi sau thắng. Chấp nhận được vì đơn vị ghi là từng dòng, không phải cả CLB.

import { supabase, unwrap } from '#supabase'
import { SLICE_TABLES, clubRow, diff, hasHalfWrittenMatch, mergeSessionSlice, toDb, toGameMove, toGamePlayer, toGameRoom, toLibPost, toRows, toStanding, toTour, toTourMatch, toTourMatchEdit, videosRow } from '#contexts/dbmap.js'
import { isoOf, monthOf, todayISO } from '#utils/dates.js'
import { t } from '#i18n'
import { SP_ON } from '#lib/games/registry.js'
import cfg from '#config/app.json' with { type: 'json' }

/* ---------- ảnh chụp lần đồng bộ gần nhất ---------- */

let synced = { clubId: null, rows: {}, club: null }

// Nạp nền (`load(id, true)`) chỉ được đè ảnh chụp khi không còn thay đổi nào chưa xuống DB.
// `gen` tăng mỗi lần có thay đổi mới hoặc một lượt ghi vừa xong; `dirty` = lượt ghi gần nhất hỏng.
let gen = 0
let dirty = false

/* ================= ĐỌC ================= */

const SESSION_TREE =
  '*, session_courts(*), attendances(*), session_guests(*), session_lineups(*),' +
  ' session_court_groups(*), matches(*, match_players(*))'

/**
 * @param {boolean} [soft] nạp nền (quay lại app): trả `null` thay vì đè nếu trong lúc chờ mạng
 *   có thay đổi chưa xuống DB. Đè lúc đó là lệch ảnh chụp với `db` → `diff` xoá mất dòng lệch.
 */
export async function load(clubId, soft = false) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const g0 = gen
  const of = (table, sel) => supabase.from(table).select(sel || '*').eq('club_id', clubId)

  const [
    club, courts, groups, members, guests, schedules, sessions,
    dues, adjustments, courtBills, manual, guestPrices,
    locks, rosterRows, changes, levelRows, joinRequests,
    challenges, playerRatings, matchEdits, clubCalibration,
    notifications, challengePredictions, liveMatches, gameSeasonPoints,
  ] = await Promise.all([
    supabase.from('clubs').select('*').eq('id', clubId).single(),
    of('courts'),
    of('member_groups', '*, group_courts(court_id)').order('sort_order', { ascending: true })
      .then((res) => (res.error && res.error.message?.includes('sort_order')
        ? of('member_groups', '*, group_courts(court_id)')
        : res)),
    of('club_members', '*, club_member_groups(group_id), profile:profiles(*)'),
    of('guests'),
    of('schedules', '*, schedule_slots(*)'),
    of('sessions', SESSION_TREE),
    of('monthly_dues'),
    of('member_adjustments'),
    of('court_bills'),
    of('transactions').eq('ref_type', 'manual'),
    of('guest_price_rules'),
    of('roster_locks'),
    supabase.from('group_memberships').select('*, member_groups!inner(club_id)')
      .eq('member_groups.club_id', clubId),
    supabase.from('member_changes').select('*, club_members!inner(club_id)')
      .eq('club_members.club_id', clubId),
    // Bảng con không có `club_id` → join lên cha để lọc, đúng khuôn `group_memberships`.
    supabase.from('member_levels').select('*, club_members!inner(club_id)')
      .eq('club_members.club_id', clubId),
    supabase.rpc('club_pending_requests', { p_club: clubId }),
    of('challenges', '*, challenge_players(*), challenge_guests(*)'),
    of('player_ratings'),
    of('match_edits'),
    of('club_calibration'),
    of('notifications').order('created_at', { ascending: false }).limit(100),
    of('challenge_predictions'),
    of('session_live_matches'),
    of('game_season_points', 'room_id, member_id, game, delta, created_at'),
  ])

  const clubRowRaw = unwrap(club)
  // DB dựng từ trước mà chưa áp 0003 thì thiếu clubs.levels và RPC club_pending_requests.
  // Nói thẳng ra thay vì chạy nửa vời rồi lỗi rải rác khắp nơi.
  if (!Object.prototype.hasOwnProperty.call(clubRowRaw, 'levels')) {
    throw new Error(t('sync.needMigrate'))
  }
  const memberRows = unwrap(members)
  const requests = joinRequests.error ? [] : (joinRequests.data || [])

  // Tài khoản thấy được: người đã ghép vào CLB + người đang xin vào (RPC trả kèm hồ sơ).
  const users = []
  const seen = new Set()
  memberRows.forEach((m) => {
    if (!m.profile || seen.has(m.profile.id)) return
    seen.add(m.profile.id)
    users.push(m.profile)
  })
  requests.forEach((r) => {
    if (seen.has(r.user_id)) return
    seen.add(r.user_id)
    users.push({
      id: r.user_id, name: r.name, nick: r.nick, phone: r.phone, email: r.email,
      gender: r.gender, level: r.level, created_at: r.created_at,
      avatar_url: r.avatar_url || '', qr_url: r.qr_url || '',
      bank_holder: r.bank_holder || '', bank_no: r.bank_no || '', bank_name: r.bank_name || '',
      bank_accounts: r.bank_accounts || [],
    })
  })

  const raw = {
    club: clubRowRaw,
    courts: unwrap(courts),
    groups: unwrap(groups),
    members: memberRows,
    guests: unwrap(guests),
    schedules: unwrap(schedules),
    sessions: unwrap(sessions),
    dues: unwrap(dues),
    adjustments: unwrap(adjustments),
    courtBills: unwrap(courtBills),
    manual: unwrap(manual),
    guestPrices: unwrap(guestPrices),
    locks: unwrap(locks),
    rosterRows: unwrap(rosterRows),
    changes: unwrap(changes),
    // DB chưa chạy 0011 thì bảng chưa có: coi như chưa ai đổi trình độ, `levelOf` rơi về ô chờ cũ.
    levelRows: levelRows.error ? [] : (levelRows.data || []),
    joinRequests: requests,
    users,
    challenges: challenges.error ? [] : (challenges.data || []),
    playerRatings: playerRatings.error ? [] : (playerRatings.data || []),
    matchEdits: matchEdits.error ? [] : (matchEdits.data || []),
    clubCalibration: clubCalibration.error ? [] : (clubCalibration.data || []),
    notifications: notifications.error ? [] : (notifications.data || []),
    challengePredictions: challengePredictions.error ? [] : (challengePredictions.data || []),
    // DB chưa chạy 0069 thì chưa có bảng: coi như sân trống, không làm hỏng cả lần nạp.
    liveMatches: liveMatches.error ? [] : (liveMatches.data || []),
    // Cược điểm mùa trong mini-game (0110). Chưa chạy migration thì coi như chưa ai cược.
    // SP_ON tắt (2026-12-04): bỏ qua sổ → điểm mùa ăn thua từ game không còn tính, dữ liệu trong bảng giữ nguyên.
    gameSeasonPoints: !SP_ON || gameSeasonPoints.error ? [] : (gameSeasonPoints.data || []),
  }

  if (soft && (synced.clubId !== clubId || pending || running || dirty || gen !== g0)) return null

  const today = todayISO()
  const db = { ...toDb(raw, { clubId }), clubId, today, month: monthOf(today) }

  // Ảnh chụp phải dựng LẠI từ `db` chứ không từ `raw`: có vậy load và save mới cùng một
  // hàm map, lệch nhau là lộ ra ngay ở lần save đầu chứ không âm thầm xoá dòng.
  synced = { clubId, rows: toRows(db, ctxOf(db)), club: JSON.stringify(clubRow(db)) }
  dirty = false
  return db
}

const ctxOf = (db) => ({ clubId: db.clubId, memberIds: new Set(db.members.map((m) => m.id)) })

/** Hai danh sách id giống nhau không kể thứ tự. */
const sameIds = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join()

/**
 * Màn ghi sân hỏi server mỗi vài giây (hai người cùng ghi sân): máy kia vừa xếp lên sân / huỷ /
 * ghi trận nào chưa?
 *
 * Bước 1 CHỈ hỏi id trận nháp và SỐ trận đã ghi của buổi — vài trăm byte, vì nhịp này chạy liên
 * tục. Giống hệt máy đang có thì thôi. Khác mới tải đủ phần của buổi (trận + người chơi, kèo của
 * buổi, Elo, hiệu chỉnh), ghép vào `db` (`mergeSessionSlice`) và dựng lại ảnh chụp đồng bộ của
 * đúng các bảng đó — không thì lần save sau tưởng các dòng vừa nạp là của mình và ghi/xoá lại.
 *
 * Trả `null` khi không có gì mới, khi lỗi mạng, HOẶC khi máy đang có thay đổi chưa xuống DB (cùng
 * luật với `load(soft)`: đè lúc đó là lệch ảnh chụp, `diff` xoá mất dòng lệch) — nhịp sau làm lại.
 * Trả `db` đã ghép khi có thay đổi.
 */
export async function pollSessionSlice(db, sessionId) {
  if (!supabase || !db || !sessionId || db.clubId !== synced.clubId) return null
  if (pending || running) return null // đằng nào cũng không ghép được — khỏi tốn lượt gọi
  const g0 = gen
  const cid = db.clubId
  const [live, count] = await Promise.all([
    supabase.from('session_live_matches').select('id').eq('session_id', sessionId),
    supabase.from('matches').select('id', { count: 'exact', head: true }).eq('session_id', sessionId),
  ])
  if (live.error || count.error) return null
  // Lượt ghi trước hỏng vì lỗi tạm (mạng chập, token hết hạn) thì `dirty` chỉ gỡ ở lần save sau. Máy để
  // mở chỉ đứng xem thì không có lần đó: nhịp nào cũng dừng ở đây, màn đứng hình tới khi đổi tab / F5.
  // Mạng vừa trả lời bước trên → đẩy lại luôn (như `refresh` khi quay lại app); ghi xong nhịp sau mới ghép.
  if (dirty) { save(db); return null }
  const localLive = (db.liveMatches || []).filter((m) => m.sessionId === sessionId).map((m) => m.id)
  const localCount = (db.matches || []).filter((m) => m.sessionId === sessionId).length
  if (sameIds(localLive, (live.data || []).map((r) => r.id)) && localCount === count.count) return null

  const of = (table, sel) => supabase.from(table).select(sel || '*').eq('club_id', cid)
  const [liveRows, matches, challenges, playerRatings, clubCalibration] = await Promise.all([
    supabase.from('session_live_matches').select('*').eq('session_id', sessionId),
    supabase.from('matches').select('*, match_players(*)').eq('session_id', sessionId),
    of('challenges', '*, challenge_players(*), challenge_guests(*)').eq('session_id', sessionId),
    of('player_ratings'),
    of('club_calibration'),
  ])
  if ([liveRows, matches, challenges, playerRatings, clubCalibration].some((r) => r.error)) return null
  if (hasHalfWrittenMatch(db, matches.data)) return null
  if (synced.clubId !== cid || pending || running || dirty || gen !== g0) return null

  const merged = mergeSessionSlice(db, {
    liveMatches: liveRows.data, matches: matches.data, challenges: challenges.data,
    playerRatings: playerRatings.data, clubCalibration: clubCalibration.data,
  }, sessionId)
  const rows = toRows(merged, ctxOf(merged))
  SLICE_TABLES.forEach((t) => { synced.rows[t] = rows[t] || [] })
  return merged
}

/* ================= GHI ================= */

let timer = null
let pending = null
let running = false
let onError = null
let onFatal = null

/** Nơi báo lỗi đồng bộ ra UI (AppContext gắn vào). */
export function setSyncErrorHandler(fn) { onError = fn }

/**
 * Nơi xử lý lỗi KHÔNG TỰ KHỎI (AppContext gắn vào — nó nạp lại CLB từ DB).
 *
 * Phải tách khỏi `onError` vì hai loại lỗi cần hai cách xử lý ngược nhau: lỗi mạng thì để yên,
 * lần save sau làm lại là xong; lỗi cố định thì làm lại bao nhiêu lần cũng hỏng.
 */
export function setSyncFatalHandler(fn) { onFatal = fn }

/**
 * Mã lỗi Postgres/PostgREST mà thử lại CÓ ăn thua — chờ một nhịp là qua.
 * Xếp nhầm cái nào vào đây là op hỏng kẹt lại trong hàng đợi mãi (xem `flush`); xếp nhầm ra
 * ngoài thì người dùng mất thay đổi vừa gõ chỉ vì DB bận một giây.
 */
const RETRY_CODES = new Set([
  '40001', // serialization_failure — hai giao dịch đụng nhau, chạy lại là xong
  '40P01', // deadlock_detected
  '55P03', // lock_not_available
  '57014', // query_canceled — statement timeout
  '53300', // too_many_connections
  '08000', '08003', '08006', // connection exception
  'PGRST301', // JWT hết hạn — supabase-js tự làm mới token rồi lần sau đi được
])

/**
 * Lỗi này thử lại có ăn thua không?
 *
 * Mất mạng thì `fetch` ném TypeError TRẦN, không có `code` — cái đó tự khỏi, cứ để lần save sau
 * làm lại. Có `code` nghĩa là Postgres/PostgREST đã trả lời hẳn hoi: '23503' khoá ngoại,
 * '42501' RLS chặn, '42703' thiếu cột, 'PGRST…' schema cache — dữ liệu hoặc lược đồ sai, chờ
 * bao lâu cũng thế, phải nạp lại từ DB thì hàng đợi mới thông.
 *
 * TRỪ nhóm `RETRY_CODES`: chúng cũng có `code` nhưng là sự cố nhất thời của DB, không phải lỗi
 * dữ liệu. Coi chúng là chí mạng thì mỗi lần DB bận một nhịp là người dùng mất thay đổi vừa gõ.
 */
export const isFatal = (e) => Boolean(e && e.code) && !RETRY_CODES.has(e.code)

/** Hẹn giờ đẩy thay đổi xuống DB. Gọi liên tục cũng chỉ ghi một lần sau debounce. */
export function save(db) {
  if (!supabase || !db || !db.clubId || db.clubId !== synced.clubId) return
  pending = db
  gen++
  clearTimeout(timer)
  timer = setTimeout(flush, cfg.sync.debounceMs)
}

/** Đẩy ngay, không chờ debounce. Dùng trước khi rời CLB. */
export function flushNow() {
  clearTimeout(timer)
  return flush()
}

async function flush() {
  if (running || !pending) return
  const db = pending
  pending = null
  running = true
  // Đổi CLB giữa lúc đang ghi thì reset() đã đặt synced.clubId = null. Mọi lần ghi vào
  // `synced` dưới đây PHẢI kiểm lại cid, không thì ảnh chụp của CLB cũ đè lên CLB mới và
  // lần save kế tiếp sẽ xoá dữ liệu của CLB cũ.
  const cid = db.clubId
  const mine = () => synced.clubId === cid
  try {
    const rows = toRows(db, ctxOf(db))
    const ops = diff(synced.rows, rows)

    const club = JSON.stringify(clubRow(db))
    if (club !== synced.club) {
      const row = clubRow(db)
      let res = await supabase.from('clubs').update(row).eq('id', cid)
      if (res.error && (res.error.message?.includes('has_member_extra_discount') || res.error.message?.includes('member_extra_discount') || res.error.message?.includes('seasons'))) {
        console.warn('[storage] DB chưa chạy migration 0024 hoặc 0055. Bỏ qua các cột mới để không chặn lưu cài đặt CLB.')
        const fallback = { ...row }
        if (res.error.message?.includes('member_extra_discount') || res.error.message?.includes('has_member_extra_discount')) {
          delete fallback.has_member_extra_discount
          delete fallback.member_extra_discount
        }
        if (res.error.message?.includes('seasons')) {
          delete fallback.seasons
        }
        res = await supabase.from('clubs').update(fallback).eq('id', cid)
      }
      unwrap(res)
      if (mine()) synced.club = club
    }
    for (const op of ops) await apply(op)

    // Chỉ ghi nhận ảnh chụp mới khi TẤT CẢ thao tác đã xong. Lỗi giữa chừng thì lần sau
    // diff lại từ ảnh chụp cũ và làm lại — mọi thao tác đều lặp lại được (upsert / delete).
    // ponytail: lỗi TẠM (mạng) thì làm lại là đúng, nhưng lỗi CỐ ĐỊNH (khoá ngoại, RLS chặn)
    // thì op hỏng nằm lại trong diff mãi và mọi thay đổi sau nó cũng không xuống được DB —
    // màn hình vẫn báo đã lưu. Nâng cấp khi cần: hoặc reload() đè state khi lỗi không phải
    // lỗi mạng, hoặc ghi nhận ảnh chụp từng phần theo op đã chạy xong.
    if (mine()) { synced.rows = rows; dirty = false }
  } catch (e) {
    if (mine()) dirty = true
    console.error('[storage] đồng bộ thất bại', e)
    if (onError) onError(e)
    // Lỗi cố định mà cứ để đó thì op hỏng nằm lại trong diff MÃI, và mọi thay đổi sau nó cũng
    // không xuống được DB trong khi màn hình vẫn báo đã lưu — im lặng, không ai biết. Nhường
    // cho AppContext nạp lại từ DB: mất đúng thay đổi vừa hỏng, đổi lấy việc màn hình nói thật.
    if (isFatal(e) && onFatal) onFatal(e)
  } finally {
    running = false
    gen++
    if (pending) flush()
  }
}

async function apply(op) {
  const q = supabase.from(op.table)
  if (op.op === 'upsert') {
    let res = op.conflict
      ? await q.upsert(op.rows, { onConflict: op.conflict, ignoreDuplicates: Boolean(op.ignoreDuplicates) })
      : await q.insert(op.rows)
    if (res.error && res.error.message?.includes('court_label')) {
      console.warn('[storage] DB chưa chạy migration 0025 (thiếu cột court_label). Bỏ qua court_label để không chặn lưu.')
      const cleanRows = op.rows.map((r) => {
        const copy = { ...r }
        delete copy.court_label
        return copy
      })
      res = op.conflict
        ? await q.upsert(cleanRows, { onConflict: op.conflict, ignoreDuplicates: Boolean(op.ignoreDuplicates) })
        : await q.insert(cleanRows)
    }
    if (res.error && res.error.message?.includes('sort_order')) {
      console.warn('[storage] DB chưa chạy migration 0056 (thiếu cột sort_order). Bỏ qua sort_order để không chặn lưu.')
      const cleanRows = op.rows.map((r) => {
        const copy = { ...r }
        delete copy.sort_order
        return copy
      })
      res = op.conflict
        ? await q.upsert(cleanRows, { onConflict: op.conflict, ignoreDuplicates: Boolean(op.ignoreDuplicates) })
        : await q.insert(cleanRows)
    }
    if (res.error && res.error.message?.includes('has_custom_pricing')) {
      console.warn('[storage] DB chưa chạy migration 0062 (thiếu cột has_custom_pricing). Bỏ qua has_custom_pricing để không chặn lưu.')
      const cleanRows = op.rows.map((r) => {
        const copy = { ...r }
        delete copy.has_custom_pricing
        return copy
      })
      res = op.conflict
        ? await q.upsert(cleanRows, { onConflict: op.conflict, ignoreDuplicates: Boolean(op.ignoreDuplicates) })
        : await q.insert(cleanRows)
    }
    if (op.table === 'matches' && res.error && res.error.message?.includes("'live_id'")) {
      console.warn('[storage] DB chưa chạy migration 0069 (thiếu cột live_id). Bỏ qua live_id để không chặn lưu.')
      // Gán lại op.rows: DB thiếu cả hai cột 0068/0069 thì đường lùi sau phải bóc tiếp trên dòng ĐÃ bóc.
      op.rows = op.rows.map((r) => {
        const copy = { ...r }
        delete copy.live_id
        return copy
      })
      res = op.conflict
        ? await q.upsert(op.rows, { onConflict: op.conflict, ignoreDuplicates: Boolean(op.ignoreDuplicates) })
        : await q.insert(op.rows)
    }
    if (op.table === 'matches' && res.error && res.error.message?.includes("'set_no'")) {
      console.warn('[storage] DB chưa chạy migration 0068 (thiếu cột set_no). Bỏ qua set_no để không chặn lưu.')
      // Gán lại op.rows: DB thiếu cả hai cột 0068/0069 thì đường lùi sau phải bóc tiếp trên dòng ĐÃ bóc.
      op.rows = op.rows.map((r) => {
        const copy = { ...r }
        delete copy.set_no
        return copy
      })
      res = op.conflict
        ? await q.upsert(op.rows, { onConflict: op.conflict, ignoreDuplicates: Boolean(op.ignoreDuplicates) })
        : await q.insert(op.rows)
    }
    if (op.table === 'club_members' && res.error && res.error.message?.includes("'start_level'")) {
      // Mất cột này thì đổi trình vì tiến bộ quay về cách cũ (lần tính lại sau chấm lại trận cũ).
      console.warn('[storage] DB chưa chạy migration 0071 (thiếu cột start_level). Bỏ qua start_level để không chặn lưu.')
      op.rows = op.rows.map((r) => {
        const copy = { ...r }
        delete copy.start_level
        return copy
      })
      res = op.conflict
        ? await q.upsert(op.rows, { onConflict: op.conflict, ignoreDuplicates: Boolean(op.ignoreDuplicates) })
        : await q.insert(op.rows)
    }
    if (op.table === 'matches' && res.error && res.error.message?.includes("'videos'")) {
      console.warn('[storage] DB chưa chạy migration 0065 (thiếu cột videos). Bỏ qua videos để không chặn lưu.')
      const cleanRows = op.rows.map((r) => {
        const copy = { ...r }
        delete copy.videos
        return copy
      })
      res = op.conflict
        ? await q.upsert(cleanRows, { onConflict: op.conflict, ignoreDuplicates: Boolean(op.ignoreDuplicates) })
        : await q.insert(cleanRows)
    }
    return unwrap(res)
  }
  if (op.op === 'delIds') {
    return unwrap(await q.delete().in('id', op.ids))
  }
  // delScope: xoá trong phạm vi (buổi / nhóm / tháng), giữ lại những dòng còn dùng.
  let del = q.delete()
  Object.keys(op.scope).forEach((c) => { del = del.eq(c, op.scope[c]) })
  if (op.child && op.keep.length) del = del.not(op.child, 'in', inList(op.keep))
  return unwrap(await del)
}

// Danh sách cho toán tử `in` của PostgREST. Số để trần (cột int), chuỗi bọc nháy kép.
const inList = (vals) => '(' + vals.map((v) =>
  (typeof v === 'number' ? String(v) : '"' + String(v).replace(/"/g, '""') + '"')
).join(',') + ')'

/** Đổi CLB: quên ảnh chụp cũ để lần save sau không so nhầm sang dữ liệu CLB khác. */
export function reset() {
  clearTimeout(timer)
  pending = null
  dirty = false
  synced = { clubId: null, rows: {}, club: null }
}

/**
 * Cập nhật snapshot cục bộ cho link/mốc thời gian video trận đấu.
 * Giúp `diff` không sinh ra thao tác upsert trên bảng `matches` khi chỉ có thông tin video thay đổi,
 * tránh bị RLS từ chối khi người gắn/sửa là thành viên thường (member).
 */
export function syncPatchMatchVideo(matchId, videoUrl, videoTimestamp, videoNote, videos) {
  if (!synced || !synced.rows || !Array.isArray(synced.rows.matches)) return
  const row = synced.rows.matches.find((m) => m.id === matchId)
  if (row) {
    row.video_url = videoUrl || null
    row.video_timestamp = videoTimestamp || null
    row.video_note = videoNote || null
    // Cùng hàm với toRows — xem videosRow. Bỏ trống (gọi kiểu cũ) thì không đụng tới.
    if (videos !== undefined) row.videos = videosRow(videos)
  }
}

/* ================= GIẢI ĐẤU (TOURNAMENT) I/O ================= */

/** Nạp danh sách các giải đấu của CLB. */
export async function loadTournaments(clubId) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const res = await supabase
    .from('tournaments')
    .select('*')
    .eq('club_id', clubId)
    .is('deleted_at', null)   // xoá mềm: giải đã xoá không hiện
    .order('starts_on', { ascending: false })
  return (unwrap(res) || []).map((t) => toTour({ tournament: t }))
}

/** Nạp toàn bộ dữ liệu của 1 giải đấu (song song theo tournament_id). */
export async function loadTournament(tournamentId) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const ofT = (table, sel) => supabase.from(table).select(sel || '*').eq('tournament_id', tournamentId)

  const [
    tourRes,
    eventsRes,
    stagesRes,
    stageLinksRes,
    registrationsRes,
    entriesRes,
    teamsRes,
    teamPlayersRes,
    groupsRes,
    groupTeamsRes,
    matchesRes,
    matchEditsRes,
    prizesRes,
    budgetLinesRes,
  ] = await Promise.all([
    supabase.from('tournaments').select('*').eq('id', tournamentId).single(),
    ofT('tournament_events').order('sort_order', { ascending: true }),
    ofT('tournament_stages').order('seq', { ascending: true }),
    ofT('tournament_stage_links'),
    ofT('tournament_registrations'),
    ofT('tournament_event_entries'),
    ofT('tournament_teams'),
    ofT('tournament_team_players'),
    ofT('tournament_groups').order('seq', { ascending: true }),
    ofT('tournament_group_teams'),
    ofT('tournament_matches').order('round', { ascending: true }).order('slot', { ascending: true }),
    ofT('tournament_match_edits').order('edited_at', { ascending: false }),
    ofT('tournament_prizes').order('rank', { ascending: true }),
    ofT('tournament_budget_lines').order('sort_order', { ascending: true }),
  ])

  // Khách ngoài CLB là danh sách của CLB (dùng lại qua nhiều giải), không theo tournament_id → nạp theo club_id.
  const tourRow = unwrap(tourRes)
  const [guestsRes, templatesRes] = tourRow ? await Promise.all([
    supabase.from('tournament_guests').select('*').eq('club_id', tourRow.club_id).is('deleted_at', null),
    // Mẫu thể thức của CLB (0060). Chưa áp 0060 thì bảng chưa có → coi như chưa có mẫu, không làm hỏng trang giải.
    supabase.from('tournament_templates').select('*').eq('club_id', tourRow.club_id).order('created_at', { ascending: true }),
  ]) : [null, null]

  return toTour({
    tournament: tourRow,
    guests: guestsRes ? unwrap(guestsRes) || [] : [],
    templates: templatesRes && !templatesRes.error ? templatesRes.data || [] : [],
    events: unwrap(eventsRes) || [],
    stages: unwrap(stagesRes) || [],
    stageLinks: unwrap(stageLinksRes) || [],
    registrations: unwrap(registrationsRes) || [],
    entries: unwrap(entriesRes) || [],
    teams: unwrap(teamsRes) || [],
    teamPlayers: unwrap(teamPlayersRes) || [],
    groups: unwrap(groupsRes) || [],
    groupTeams: unwrap(groupTeamsRes) || [],
    matches: unwrap(matchesRes) || [],
    matchEdits: unwrap(matchEditsRes) || [],
    prizes: unwrap(prizesRes) || [],
    budgetLines: unwrap(budgetLinesRes) || [],
  })
}

/* ================= TRUY VẾT (0070) ================= */

/**
 * Đọc hết mọi trang của một truy vấn — Supabase trả tối đa `trace.pageSize` dòng mỗi lần, mà lịch
 * sử thay đổi vượt mức đó rất nhanh (một lần bấm "Tính lại toàn bộ" ≈ vài trăm dòng).
 * `build(from, to)` dựng truy vấn đã có `.order(...)` ổn định.
 */
async function allPages(build) {
  const size = cfg.trace?.pageSize || 1000
  const out = []
  for (let from = 0; ; from += size) {
    const rows = unwrap(await build(from, from + size - 1)) || []
    out.push(...rows)
    if (rows.length < size) return out
  }
}

/**
 * Dữ liệu cho backtest truy vết (`lib/trace.js`): các bảng ảnh hưởng Elo / điểm mùa ở dạng PHẲNG
 * (đúng dòng Postgres) + toàn bộ `audit_log` của CLB. Chỉ chủ CLB đọc được `audit_log` (RLS 0070) —
 * DB chưa chạy 0070 thì `audit` rỗng và `auditError` nói lý do, phần bảng vẫn xuất được.
 */
export async function loadTrace(clubId) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const of = (table, sel) => supabase.from(table).select(sel || '*').eq('club_id', clubId)
  const strip = (rows, k) => (rows || []).map(({ [k]: _drop, ...r }) => r)
  const [clubs, members, levels, guests, sessions, sGuests, atts, matches, challenges, preds, ratings, cals] = await Promise.all([
    supabase.from('clubs').select('id, code, name, levels, seasons').eq('id', clubId),
    of('club_members', 'id, club_id, name, level, start_level, gender, active, user_id'),
    supabase.from('member_levels').select('*, club_members!inner(club_id)').eq('club_members.club_id', clubId),
    of('guests', 'id, club_id, name, level, gender'),
    of('sessions', 'id, club_id, date, status'),
    supabase.from('session_guests').select('id, session_id, guest_id, member_id, level, gender, sessions!inner(club_id)')
      .eq('sessions.club_id', clubId),
    supabase.from('attendances').select('session_id, member_id, status, sessions!inner(club_id)').eq('sessions.club_id', clubId),
    allPages((a, b) => supabase.from('matches').select('*, match_players(*), sessions!inner(club_id)')
      .eq('sessions.club_id', clubId).order('id').range(a, b)),
    of('challenges', '*, challenge_players(*), challenge_guests(*)'),
    of('challenge_predictions'),
    of('player_ratings'),
    of('club_calibration'),
  ])
  const ms = strip(matches, 'sessions')
  const chs = unwrap(challenges) || []
  const tables = {
    clubs: unwrap(clubs) || [],
    club_members: unwrap(members) || [],
    member_levels: strip(unwrap(levels), 'club_members'),
    guests: unwrap(guests) || [],
    sessions: unwrap(sessions) || [],
    session_guests: strip(unwrap(sGuests), 'sessions'),
    attendances: strip(unwrap(atts), 'sessions'),
    matches: ms.map(({ match_players: _p, ...m }) => m),
    match_players: ms.flatMap((m) => m.match_players || []),
    challenges: chs.map(({ challenge_players: _p, challenge_guests: _g, ...c }) => c),
    challenge_players: chs.flatMap((c) => c.challenge_players || []),
    challenge_guests: chs.flatMap((c) => c.challenge_guests || []),
    challenge_predictions: unwrap(preds) || [],
    player_ratings: unwrap(ratings) || [],
    club_calibration: unwrap(cals) || [],
  }
  let audit = []
  let auditError = null
  try {
    audit = await allPages((a, b) => supabase.from('audit_log').select('*').eq('club_id', clubId).order('id').range(a, b))
  } catch (e) {
    auditError = e.message || String(e)
  }
  return { tables, audit, auditError }
}

/** Nạp riêng danh sách trận và lịch sử sửa để phục vụ polling 15s. */
export async function loadTournamentMatches(tournamentId) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const [matchesRes, editsRes] = await Promise.all([
    supabase.from('tournament_matches').select('*').eq('tournament_id', tournamentId).order('round', { ascending: true }).order('slot', { ascending: true }),
    supabase.from('tournament_match_edits').select('*').eq('tournament_id', tournamentId).order('edited_at', { ascending: false }),
  ])
  const matches = unwrap(matchesRes) || []
  const edits = unwrap(editsRes) || []
  return {
    matches: matches.map(toTourMatch),
    matchEdits: edits.map(toTourMatchEdit),
  }
}

// Bảng khoá chính kép (không có cột `id`) → khoá để upsert / xoá theo dòng.
const TOUR_KEYS = {
  tournament_event_entries: ['event_id', 'registration_id'],
  tournament_team_players: ['team_id', 'registration_id'],
  tournament_group_teams: ['group_id', 'team_id'],
}
// Chỉ RPC được ghi (DB cũng không có policy ghi) — gọi nhầm ở đây là lỗi lập trình, báo sớm.
const RPC_ONLY = new Set(['tournament_matches', 'tournament_match_edits'])

/**
 * Ghi trực tiếp một bảng giải đấu, theo từng dòng. `rows` là dòng DB (snake_case, qua `tourRows`).
 * `delete` nhận dòng (bảng khoá kép) hoặc id.
 */
export async function tournamentWrite(table, op, rows) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  if (RPC_ONLY.has(table)) throw new Error(`tournamentWrite: ${table} chỉ ghi qua RPC`)
  const keys = TOUR_KEYS[table] || ['id']
  if (op === 'upsert') return unwrap(await supabase.from(table).upsert(rows, { onConflict: keys.join(',') }))
  if (op === 'insert') return unwrap(await supabase.from(table).insert(rows))
  // Sửa hàng CÓ SẴN. Không dùng upsert: INSERT … ON CONFLICT vẫn chạy trigger BEFORE INSERT — với
  // tournament_teams đó là khoá đội hình (0057), nên đội đã chốt không ghi được số bốc thăm / ghim.
  if (op === 'update') {
    for (const { id, ...patch } of rows) unwrap(await supabase.from(table).update(patch).eq('id', id))
    return null
  }
  if (op === 'delete') {
    if (keys[0] === 'id') {
      const ids = rows.map((r) => (r && typeof r === 'object' ? r.id : r))
      return unwrap(await supabase.from(table).delete().in('id', ids))
    }
    for (const r of rows) {
      const match = Object.fromEntries(keys.map((k) => [k, r[k]]))
      if (keys.some((k) => !match[k])) throw new Error(`tournamentWrite: thiếu khoá ${keys.join('+')} để xoá ${table}`)
      unwrap(await supabase.from(table).delete().match(match))
    }
    return null
  }
  throw new Error('tournamentWrite: op không hỗ trợ: ' + op)
}

/** Gọi RPC giải đấu (SECURITY DEFINER). */
export async function tournamentRpc(name, args) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const res = await supabase.rpc(name, args)
  return unwrap(res)
}

/* ================= THƯ VIỆN BÀI TẬP I/O (0066) ================= */
// Không nằm trong `db`: bài ghi thẳng từng dòng, lượt xem / lưu / ghim chỉ qua RPC library_*.

/** Dấu của MÌNH trên từng bài: { [postId]: { viewedAt, saved } }. */
const marksOf = (rows) => Object.fromEntries((rows || []).map((m) => [m.post_id, { viewedAt: m.viewed_at, saved: !!m.saved }]))

/** Mọi bài đang hiện của CLB (mới trước) + dấu của mình. `memberId` null = chưa ghép hồ sơ, không có dấu. */
export async function loadLibrary(clubId, memberId) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const [posts, marks] = await Promise.all([
    supabase.from('library_posts').select('*').eq('club_id', clubId).eq('status', 'active')
      .order('created_at', { ascending: false }),
    memberId
      ? supabase.from('library_marks').select('post_id, viewed_at, saved').eq('club_id', clubId).eq('member_id', memberId)
      : { data: [], error: null },
  ])
  return { posts: (unwrap(posts) || []).map(toLibPost), marks: marksOf(unwrap(marks)) }
}

/** Một bài + dấu của mình. Bài đã ẩn / không thuộc CLB của mình → post null. */
export async function loadLibraryPost(postId, memberId) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const [post, mark] = await Promise.all([
    supabase.from('library_posts').select('*').eq('id', postId).eq('status', 'active').maybeSingle(),
    memberId
      ? supabase.from('library_marks').select('post_id, viewed_at, saved').eq('post_id', postId).eq('member_id', memberId)
      : { data: [], error: null },
  ])
  const row = unwrap(post)
  return { post: row ? toLibPost(row) : null, mark: marksOf(unwrap(mark))[postId] || null }
}

/** Ai đã xem bài, mới nhất trước. RLS chỉ trả đủ cho chủ CLB. */
export async function loadLibraryViewers(postId) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const res = await supabase.from('library_marks').select('member_id, viewed_at').eq('post_id', postId)
    .not('viewed_at', 'is', null).order('viewed_at', { ascending: false })
  return (unwrap(res) || []).map((m) => ({ memberId: m.member_id, viewedAt: m.viewed_at }))
}

/** `row` là dòng DB (qua `libPostRow`). Không có upsert: cột id / club_id / author_id không cấp quyền UPDATE. */
export async function libraryWrite(op, id, row) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  if (op === 'insert') return unwrap(await supabase.from('library_posts').insert({ ...row, id }))
  if (op === 'update') return unwrap(await supabase.from('library_posts').update(row).eq('id', id))
  throw new Error('libraryWrite: op không hỗ trợ: ' + op)
}

export async function libraryRpc(name, args) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  return unwrap(await supabase.rpc(name, args))
}




/* ================= BẢNG CHỐT MÙA I/O (0073) ================= */
// Không nằm trong `db` gốc: chỉ nạp khi mở một mùa đã chốt, ghi qua RPC season_freeze.

/** Bảng chốt của một mùa, theo hạng. */
export async function loadSeasonStandings(clubId, seasonId) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const res = await supabase.from('season_standings').select('rank, points, data')
    .eq('club_id', clubId).eq('season_id', seasonId).order('rank', { ascending: true })
  return (unwrap(res) || []).map(toStanding)
}

/** Chốt bảng một mùa VÀ ghi `clubs.seasons` trong cùng một giao dịch. Trả số dòng đã chốt. */
export async function freezeSeason(clubId, seasonId, rows, seasons) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  return unwrap(await supabase.rpc('season_freeze', { p_club: clubId, p_season_id: seasonId, p_rows: rows, p_seasons: seasons }))
}

/* ================= MINI-GAME I/O (0074) ================= */
// Không nằm trong `db`: trang tự nạp, mọi lượt ghi qua RPC game_*. Phòng đang mở nghe realtime.

const ROOM_SEL = '*, game_room_players(*)'

/**
 * Sảnh: phòng đang chờ / đang chơi của CLB (mới trước) + các ván đã xong mình từng ngồi (để đếm
 * thắng thua). Phòng riêng (`private`) vẫn trả về — sảnh tự ẩn, trừ phòng mình đang ngồi.
 * `withStats` false → bỏ truy vấn ván đã xong (nặng nhất, tới statsLimit dòng), `finished` = null:
 * sảnh hỏi lại mỗi lobbyPollMs chỉ cần danh sách phòng, thống kê nạp một lần lúc mở trang.
 */
export async function loadGameLobby(clubId, memberId, withStats = true) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const [open, mine] = await Promise.all([
    supabase.from('game_rooms').select(ROOM_SEL).eq('club_id', clubId).in('status', ['waiting', 'playing'])
      .order('created_at', { ascending: false }).limit(cfg.games.lobbyLimit),
    memberId && withStats
      ? supabase.from('game_rooms').select('id, game, result, game_room_players!inner(member_id, seat)')
        .eq('club_id', clubId).eq('status', 'finished').eq('game_room_players.member_id', memberId)
        .order('ended_at', { ascending: false }).limit(cfg.games.statsLimit)
      : { data: [], error: null },
  ])
  return {
    rooms: (unwrap(open) || []).map(toGameRoom),
    finished: withStats
      ? (unwrap(mine) || []).map((r) => ({ game: r.game, result: r.result, seat: num0(r.game_room_players?.[0]?.seat) }))
      : null,
  }
}

const num0 = (v) => (v == null ? null : Number(v))

/**
 * Bảng xếp hạng game (0091 game_board): mỗi (game, thành viên) một dòng đã cộng dồn trên server.
 * month 'YYYY-MM' theo giờ VN, null = từ trước tới nay. Xếp hạng ở lib/games/registry.js boardOf.
 */
/** Ví xu cả CLB (0093 game_wallets): chỉ người đã chơi phòng có cược. Người chưa có dòng = COIN_START. */
export async function loadGameWallets(clubId) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const rows = unwrap(await supabase.rpc('game_wallets', { p_club: clubId })) || []
  return rows.map((r) => ({
    memberId: r.member_id, balance: Number(r.balance) || 0,
    played: Number(r.played) || 0, won: Number(r.won) || 0, lost: Number(r.lost) || 0,
  }))
}

/** Xu ăn thua của một phòng đã xong → { [memberId]: delta }. Phòng không cược / chưa xong → {}. */
export async function loadRoomCoins(roomId) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  // 0101: sổ game_coin_tx — mang vào (−) + nhận về (+) của phòng cộng lại = ăn thua của ván.
  const rows = unwrap(await supabase.from('game_coin_tx').select('member_id, delta').eq('room_id', roomId)) || []
  const out = {}
  for (const r of rows) out[r.member_id] = (out[r.member_id] || 0) + (Number(r.delta) || 0)
  return out
}

/** Điểm mùa ăn thua của một phòng (0110) → { [memberId]: delta }. */
export async function loadRoomSp(roomId) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const rows = unwrap(await supabase.from('game_season_points').select('member_id, delta').eq('room_id', roomId)) || []
  return Object.fromEntries(rows.map((r) => [r.member_id, Number(r.delta) || 0]))
}

/** Sổ xu của một người (0101 game_coin_tx), mới nhất trước → [{ id, roomId, game, kind, delta, balance, at }]. */
export async function loadMemberCoins(memberId, limit) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const rows = unwrap(await supabase.from('game_coin_tx').select('id, room_id, kind, delta, balance, created_at, game_rooms(game)')
    .eq('member_id', memberId).order('id', { ascending: false }).limit(limit)) || []
  return rows.map((r) => ({
    id: r.id, roomId: r.room_id || null, game: r.game_rooms?.game || null, kind: r.kind,
    delta: Number(r.delta) || 0, balance: Number(r.balance) || 0, at: r.created_at || null,
  }))
}

/** Ví của tôi trong CLB (0101 game_my_wallet: mở ví lần đầu + cứu trợ nếu đủ điều kiện) → số dư. */
export async function loadMyWallet(clubId) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  return Number(unwrap(await supabase.rpc('game_my_wallet', { p_club: clubId }))) || 0
}

/**
 * BXH mini-game. `range` = 'YYYY-MM' (một tháng) | { from, to } (ngày ISO, null = không chặn) | null (từ trước tới nay).
 * Dùng game_board_range (0103: thêm streak + coins, game '*' = chuỗi trên mọi game). DB chưa chạy 0103 thì lùi về
 * game_board (0091) — chỉ được tháng trọn / tất cả, không có chuỗi và xu.
 */
export async function loadGameBoard(clubId, range) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const month = typeof range === 'string' ? range : null
  const from = month ? month + '-01' : range?.from || null
  const to = month ? isoOf(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)) : range?.to || null
  const res = await supabase.rpc('game_board_range', { p_club: clubId, p_from: from, p_to: to })
  let rows
  if (res.error?.code === 'PGRST202') {
    // Hàm 0103 chưa có trên DB: chỉ lùi được khi xem cả tháng hoặc tất cả.
    if (!month && (from || to)) throw new Error('Cần chạy migration 0103_games_board_range.sql')
    rows = unwrap(await supabase.rpc('game_board', { p_club: clubId, p_month: month }))
  } else rows = unwrap(res)
  return (rows || []).map((r) => ({
    game: r.game, memberId: r.member_id,
    played: Number(r.played) || 0, won: Number(r.won) || 0, drawn: Number(r.drawn) || 0, lost: Number(r.lost) || 0,
    points: Number(r.points) || 0, streak: r.streak == null ? null : Number(r.streak), coins: Number(r.coins) || 0,
  }))
}

/** Một phòng + ghế + toàn bộ log nước đi theo seq. Không thấy (khác CLB / sai id) → room null. */
export async function loadGameRoom(roomId) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const [room, moves] = await Promise.all([
    supabase.from('game_rooms').select(ROOM_SEL).eq('id', roomId).maybeSingle(),
    supabase.from('game_moves').select('seq, seat, move, created_at').eq('room_id', roomId).order('seq', { ascending: true }),
  ])
  const row = unwrap(room)
  return { room: row ? toGameRoom(row) : null, moves: (unwrap(moves) || []).map(toGameMove) }
}

/**
 * Bài chia trong phòng (game có bài úp, 0078) → { [seat]: cards }. RLS: đang chơi chỉ trả tay của người gọi
 * ({} nếu là người xem); hết ván thì trả mọi tay để lật bài. Ghế -1 (nọc bài) không bao giờ trả.
 */
export async function loadGameHand(roomId) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const res = await supabase.from('game_hands').select('seat, cards').eq('room_id', roomId)
  return Object.fromEntries((unwrap(res) || []).map((h) => [h.seat, h.cards || []]))
}

/** Mã mời → id phòng của CLB, hoặc null. */
export async function findGameRoom(clubId, code) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  const res = await supabase.from('game_rooms').select('id').eq('club_id', clubId).eq('code', code).maybeSingle()
  return unwrap(res)?.id || null
}

export async function gameRpc(name, args) {
  if (!supabase) throw new Error('Chưa cấu hình Supabase')
  return unwrap(await supabase.rpc(name, args))
}

/**
 * Nghe thay đổi của MỘT phòng. `on(ev)` nhận:
 *   { type: 'move', move }      — một nước mới
 *   { type: 'room', room }      — phòng đổi trạng thái (không kèm ghế)
 *   { type: 'player', player }  — ghế đổi
 *   { type: 'resync' }          — vừa nối (lại) xong: nạp lại cả phòng, có thể đã lỡ sự kiện lúc mất mạng
 *   { type: 'chat', msg }       — tin nhắn trong phòng (broadcast: chỉ ai đang mở phòng thấy, không lưu DB)
 *   { type: 'here', ids }       — ai đang mở phòng (presence, gồm cả mình) — để đếm người xem
 *   { type: 'count' }           — chủ phòng vừa bấm Bắt đầu: mọi máy đếm ngược 3-2-1 (broadcast, off.count() gửi)
 * Trả hàm huỷ nghe; `off.say(msg)` gửi một tin chat lên kênh (kênh không gửi lại cho chính mình).
 * `me` = member id của máy này (khai với presence; null = khách, không khai).
 */
export function subscribeGameRoom(roomId, on, me = null) {
  if (!supabase) return () => {}
  const filter = 'room_id=eq.' + roomId
  const ch = supabase.channel('game:' + roomId, me ? { config: { presence: { key: me } } } : undefined)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'game_moves', filter },
      (p) => on({ type: 'move', move: toGameMove(p.new) }))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'game_room_players', filter },
      (p) => p.new && on({ type: 'player', player: toGamePlayer(p.new) }))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_rooms', filter: 'id=eq.' + roomId },
      (p) => on({ type: 'room', room: toGameRoom(p.new) }))
    .on('broadcast', { event: 'chat' }, (p) => p.payload && on({ type: 'chat', msg: p.payload }))
    .on('broadcast', { event: 'count' }, () => on({ type: 'count' }))
    .on('presence', { event: 'sync' }, () => on({ type: 'here', ids: Object.keys(ch.presenceState()) }))
    .subscribe((status) => {
      if (status !== 'SUBSCRIBED') return
      on({ type: 'resync' })
      if (me) ch.track({ at: Date.now() }).catch(() => {})
    })
  const off = () => { supabase.removeChannel(ch) }
  off.say = (msg) => ch.send({ type: 'broadcast', event: 'chat', payload: msg })
  off.count = () => ch.send({ type: 'broadcast', event: 'count', payload: {} })
  return off
}
