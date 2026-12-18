import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApp } from '#contexts/AppContext.jsx'
import { birthdaysToday, pickVariant } from '#lib/birthday.js'
import { greetingSegs, parseGreeting } from '#lib/sakura.js'
import { todayISO } from '#utils/dates.js'
import { t } from '#i18n'

/**
 * Sự kiện sinh nhật: banner đầu trang chủ cho cả CLB + thiệp popup, cùng khung với 20/10
 * (SakuraEvent.jsx). Ai sinh nhật hôm nay lấy từ `club_members.birthday` (0115).
 * - Người có sinh nhật: thiệp tự mở MỘT lần trong ngày, banner có nút "Xem lại thiệp".
 * - Người khác: banner có nút "Gửi lời chúc" → thiệp mở ra là ô viết lời chúc (KHÔNG thấy lời chúc
 *   mẫu, KHÔNG thổi nến — hai thứ đó chỉ dành cho người có sinh nhật). Gửi xong bung confetti và
 *   lật sang mặt "Đã gửi" (event_wishes, 0116). Không ghi khoá đã-xem.
 * Thiệp: bánh kem 3 nến → bấm "Thổi nến" → nến tắt, khói bay, hát Happy Birthday, confetti bung
 * → mặt sau "Điều ước đã gửi". Lời chúc chọn 1 trong 3 mẫu (vi.json birthday.msg*), dàn chữ bằng
 * #lib/sakura.js nên dùng được `**cụm**` như thiệp 20/10.
 *
 * Xem trước ngoài ngày sinh nhật: thêm `?birthday` vào URL trang chủ (với tư cách chính mình) hoặc
 * `?birthday=<id thành viên>` (với tư cách người đó). Xem trước không ghi khoá đã-xem.
 *
 * Bảng màu cố ý nằm ngoài token (giống SakuraEvent): banner nền đêm, thiệp nền giấy kem, giống
 * nhau ở cả hai theme.
 */
const BD = {
  // banner (nền đêm)
  gold: '#FFC75C', goldSoft: '#FFDD94', ink: '#2B1A04', textBanner: '#F1E6D2', white: '#FFFFFF',
  line: 'rgba(255,205,120,.32)',
  banner: 'radial-gradient(120% 150% at 100% 0%, rgba(255,196,92,.26), transparent 58%), radial-gradient(80% 120% at 0% 100%, rgba(255,143,163,.16), transparent 60%), linear-gradient(120deg,#151A33 0%,#211A3A 60%,#33203F 100%)',
  thumb: 'radial-gradient(circle at 50% 45%, rgba(255,210,130,.38), rgba(40,28,62,.65) 72%)',
  bannerBtn: 'linear-gradient(180deg,#FFDB8F,#F5AE3C)', chipBg: 'rgba(255,214,140,.12)',
  // thiệp (nền giấy kem)
  paper: '#FFFCF5', title: '#2E1D08', body: '#4C3A22', soft: '#8A6A3A', deep: '#8A4B0B', accent: '#D9822B',
  paperLine: 'rgba(226,160,60,.28)', chip: '#FFF4DC', chipLine: 'rgba(226,160,60,.3)', hl: '#FFEBC2',
  box: 'linear-gradient(135deg,#FFF7E6,#FFE9C2)', boxLine: 'rgba(226,160,60,.3)', footLine: 'rgba(226,160,60,.16)',
  shadow: '0 24px 60px rgba(120,70,10,.22)',
  scrim: 'radial-gradient(70% 50% at 50% 40%, rgba(255,205,120,.45), transparent 75%), rgba(255,248,235,.8)',
  cta: 'linear-gradient(180deg,#FFD27A,#F5A93A)', ctaShadow: '0 8px 20px rgba(245,169,58,.34), inset 0 1px 0 rgba(255,255,255,.5)',
  ghost: '#FFF4DC', ghostLine: 'rgba(226,160,60,.45)',
}
const EASE = 'cubic-bezier(.2,.8,.2,1)'
const CONFETTI = ['#FFC75C', '#FF8FA3', '#7CD3C8', '#B9A7FF', '#FF9F5A', '#8FD16A']
const VARIANTS = 3
// Ghim một mẫu cho cả CLB trong năm (chỉ số 0-based: 1 = msg1/final1 = "mẫu 2"). Năm không có ở
// đây thì mỗi người một mẫu theo `pickVariant`.
const VARIANT_BY_YEAR = { 2026: 1, 2027: 1 }
// Thổi nến: nến tắt + khói (BLOW_MS) → confetti bung (BURST_MS) → mặt sau.
const BLOW_MS = 700
const BURST_MS = 1100

/** Số giả ngẫu nhiên theo seed: confetti đứng yên chỗ cũ giữa các lần render. */
function rng(seed) {
  let s = seed % 2147483647 || 1
  return () => ((s = (s * 16807) % 2147483647), (s - 1) / 2147483646)
}

function seen(key) {
  try { return localStorage.getItem(key) !== null } catch { return false }
}

/** Câu đầu "Happy Birthday to you" (dân gian, không bản quyền) bằng hộp nhạc sine. */
function song(acRef) {
  try {
    const C = window.AudioContext || window.webkitAudioContext
    if (!C) return
    acRef.current = acRef.current || new C()
    const ac = acRef.current
    let at = ac.currentTime + 0.05
    ;[[392, 0.27], [392, 0.13], [440, 0.4], [392, 0.4], [523.25, 0.4], [493.88, 0.8]].forEach(([f, d]) => {
      ;[1, 2].forEach((k) => {
        const o = ac.createOscillator(), g = ac.createGain()
        o.type = 'sine'
        o.frequency.value = f * k
        g.gain.setValueAtTime(0, at)
        g.gain.linearRampToValueAtTime(k === 1 ? 0.08 : 0.02, at + 0.02)
        g.gain.exponentialRampToValueAtTime(0.0001, at + d + 0.5)
        o.connect(g)
        g.connect(ac.destination)
        o.start(at)
        o.stop(at + d + 0.6)
      })
      at += d
    })
  } catch {
    // trình duyệt chặn âm thanh — thiệp vẫn chạy bình thường
  }
}

const joinNames = (names) => (names.length < 2 ? names[0] || '' : names.slice(0, -1).join(', ') + ' & ' + names[names.length - 1])

export default function BirthdayEvent({ member, isMobile }) {
  const { db } = useApp()
  const [params] = useSearchParams()
  const previewId = params.get('birthday')
  const preview = previewId !== null
  const today = todayISO()
  const members = db.members
  const club = db.club?.name || ''
  const target = (previewId && (members || []).find((m) => m.id === previewId)) || member
  const stars = useMemo(() => {
    const list = birthdaysToday(members, today)
    return preview && target && !list.some((m) => m.id === target.id) ? [target, ...list] : list
  }, [members, today, preview, target])
  const mine = target && stars.find((s) => s.id === target.id)
  const key = `badminclub_bd_${today}_${target?.id}`

  const [rm] = useState(() => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
  })
  const [autoOpen] = useState(() => !!mine && (preview || !seen(key)))
  const [openId, setOpenId] = useState(autoOpen ? mine.id : null)
  const [closing, setClosing] = useState(false)

  // Ghi khoá ngay lúc thiệp tự mở: tắt app giữa chừng thì lần sau chỉ còn banner.
  useEffect(() => {
    if (!autoOpen || preview) return
    try { localStorage.setItem(key, '1') } catch { /* storage tắt — tệ nhất là thiệp tự mở thêm lần nữa */ }
  }, [autoOpen, preview, key])

  useEffect(() => {
    if (!closing) return
    const id = setTimeout(() => { setOpenId(null); setClosing(false) }, 280)
    return () => clearTimeout(id)
  }, [closing])

  if (!stars.length) return null
  const star = openId && stars.find((s) => s.id === openId)

  return (
    <>
      <Banner isMobile={isMobile} rm={rm} club={club} stars={stars} mine={mine} onOpen={(id) => { setClosing(false); setOpenId(id) }} />
      {star && (
        <Card
          key={star.id}
          isMobile={isMobile}
          rm={rm}
          star={star}
          own={!!mine && mine.id === star.id}
          club={club}
          today={today}
          closing={closing}
          onClose={() => setClosing(true)}
        />
      )}
    </>
  )
}

/* ============================ BANNER ============================ */

function Banner({ isMobile, rm, club, stars, mine, onOpen }) {
  const m = isMobile
  const names = joinNames(stars.map((s) => s.name))
  const others = stars.filter((s) => s.id !== mine?.id)
  const btn = (label, id) => (
    <button key={id} type="button" onClick={() => onOpen(id)} style={{
      ...S.btnReset, position: 'relative', flexShrink: 0,
      padding: m ? '9px 14px' : '11px 18px', borderRadius: 999, background: BD.bannerBtn, color: BD.ink,
      font: `600 ${m ? 12.5 : 14}px/1 var(--font-sans)`, whiteSpace: 'nowrap',
    }}>
      <span style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', pointerEvents: 'none', boxShadow: '0 0 16px rgba(255,199,92,.5)', animation: rm ? 'none' : 'bdGlow 2.2s ease-out infinite' }} />
      {!rm && (
        <span style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', overflow: 'hidden', pointerEvents: 'none' }}>
          <span style={{
            position: 'absolute', top: 0, bottom: 0, left: 0, width: '40%', animation: 'skShine 2.8s ease-in-out infinite',
            background: 'linear-gradient(100deg, rgba(255,255,255,0), rgba(255,255,255,.75), rgba(255,255,255,0))',
          }} />
        </span>
      )}
      <span style={{ position: 'relative' }}>{label}</span>
    </button>
  )
  // Mỗi người một chip phụ (không viền nổi) để gửi lời chúc từng người khi trùng ngày.
  const chip = (s) => (
    <button key={s.id} type="button" onClick={() => onOpen(s.id)} style={{
      ...S.btnReset, gap: 6, padding: m ? '7px 11px' : '8px 13px', borderRadius: 999, background: BD.chipBg,
      border: '1px solid ' + BD.line, color: BD.goldSoft, font: `600 ${m ? 12 : 13}px/1 var(--font-sans)`, whiteSpace: 'nowrap',
    }}>
      <span aria-hidden="true">💌</span>{t('birthday.wishOf', { name: s.name })}
    </button>
  )
  // Một người (hoặc chính mình): nút chính. Nhiều người: nút của mình (nếu có) + chip từng người.
  const actions = [
    mine && btn(t('birthday.reopen'), mine.id),
    !mine && stars.length === 1 && btn(t('birthday.wish'), stars[0].id),
    ...(stars.length > 1 || (mine && others.length) ? others.map(chip) : []),
  ].filter(Boolean)

  return (
    <div style={{ position: 'relative', borderRadius: m ? 16 : 18, overflow: 'hidden', border: '1px solid ' + BD.line, background: BD.banner }}>
      <Confetti seed={m ? 5 : 9} count={m ? 10 : 18} fall={m ? 170 : 190} scale={m ? 0.8 : 0.95} rm={rm} />
      <Bunting count={m ? 9 : 16} height={m ? 14 : 18} rm={rm} />
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: m ? 12 : 24, padding: m ? '22px 14px 14px 16px' : '28px 20px 20px 28px' }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: m ? 6 : 8 }}>
          <span style={{ font: `600 ${m ? 10 : 11}px/1 var(--font-mono)`, letterSpacing: '.14em', textTransform: 'uppercase', color: BD.goldSoft }}>
            {t('birthday.overline')}
          </span>
          <span style={{ font: `700 ${m ? 20 : 30}px/1.1 var(--font-display)`, letterSpacing: '-0.01em', color: BD.white, textWrap: 'balance' }}>
            {t('birthday.bannerTitle', { names })}
          </span>
          <span style={{ font: `400 ${m ? 12.5 : 14.5}px/1.45 var(--font-sans)`, color: BD.textBanner }}>
            {mine ? t('birthday.bannerTextMe', { club }) : t('birthday.bannerText', { club, names })}
          </span>
          {m && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4, minWidth: 0 }}>{actions}</div>}
        </div>
        {!m && <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 8, flexShrink: 0 }}>{actions}</div>}
        <div style={{
          position: 'relative', flexShrink: 0, width: m ? 84 : 200, height: m ? 84 : 112, borderRadius: 14,
          overflow: 'hidden', background: BD.thumb, border: '1px solid ' + BD.line, display: 'grid', placeItems: 'center',
        }}>
          <Cake size={m ? 70 : 104} lit rm={rm} />
        </div>
      </div>
    </div>
  )
}

/* ============================ THIỆP ============================ */

const SEG_STYLE = {
  hl: { fontWeight: 600, color: BD.title, background: BD.hl, padding: '1px 4px', borderRadius: 5, WebkitBoxDecorationBreak: 'clone', boxDecorationBreak: 'clone' },
  odd: { fontWeight: 700, color: BD.accent, letterSpacing: '.04em' },
  name: { fontWeight: 700 },
}
function Segs({ segs }) {
  return segs.map((s, i) => <span key={i} style={SEG_STYLE[s.kind]}>{s.t}</span>)
}

function Card({ isMobile, rm, star, own, club, today, closing, onClose }) {
  const m = isMobile
  const { db, a } = useApp()
  // open → blow (nến tắt, khói) → burst (confetti) → final (mặt sau)
  const [phase, setPhase] = useState('open')
  const acRef = useRef(null)
  const year = today.slice(0, 4)
  // Lời chúc (event_wishes, 0116): người khác viết/sửa lời của mình; chủ thiệp xem lời đã nhận năm nay.
  const [wish, setWish] = useState('')
  const [saved, setSaved] = useState('')
  const [sending, setSending] = useState(false)
  const [got, setGot] = useState(null)

  useEffect(() => {
    let live = true
    if (own) {
      a.loadWishes(star.id, 'birthday').then((rows) => { if (live) setGot(rows.filter((r) => String(r.year) === year)) })
    } else {
      a.loadMyWish({ event: 'birthday', year, toMember: star.id }).then((txt) => { if (live && txt) { setWish(txt); setSaved(txt) } })
    }
    return () => { live = false }
  }, [a, own, star.id, year])

  const nameOf = (id) => (db.members || []).find((x) => x.id === id)?.name || t('wishes.someone')
  const name = star.name
  const v = VARIANT_BY_YEAR[year] ?? pickVariant(star.id, year, VARIANTS)
  const msg = parseGreeting(t(`birthday.msg${v}`, { name, club }), name)
  const final = greetingSegs(t(`birthday.final${v}`, { club }), null)
  const date = today.slice(5).split('-').reverse().join('.') + '.' + today.slice(0, 4)
  const back = phase === 'burst' || phase === 'final'
  const cakeSize = m ? 128 : 150

  useEffect(() => {
    if (phase === 'blow') {
      const id = setTimeout(() => setPhase('burst'), rm ? 100 : BLOW_MS)
      return () => clearTimeout(id)
    }
    if (phase === 'burst') {
      const id = setTimeout(() => setPhase('final'), rm ? 100 : BURST_MS)
      return () => clearTimeout(id)
    }
  }, [phase, rm])

  const blow = () => {
    if (phase !== 'open') return
    // Chỉ hát lúc bấm: có cú bấm nên trình duyệt không chặn âm thanh.
    song(acRef)
    setPhase('blow')
  }
  // Người khác KHÔNG thổi nến (đó là phần của người có sinh nhật): gửi xong thì bung confetti,
  // nến vẫn cháy, rồi lật sang mặt "Đã gửi".
  const sendWish = async () => {
    if (phase !== 'open' || sending || !wish.trim() || wish.trim() === saved) return
    setSending(true)
    const ok = await a.sendWish({ event: 'birthday', year, toMember: star.id, text: wish })
    setSending(false)
    if (!ok) return
    setSaved(wish.trim())
    setPhase('burst')
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={t('birthday.cardTitle')} style={{
      position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: m ? 16 : 32, background: BD.scrim, backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
      animation: rm ? 'none' : closing ? 'skFadeOut .28s ease both' : 'skFade .3s ease both',
    }}>
      <Confetti seed={m ? 3 : 17} count={m ? 22 : 34} fall={900} scale={m ? 1 : 1.15} rm={rm} />
      <div style={{
        position: 'relative', width: '100%', maxWidth: m ? 342 : 440, maxHeight: '100%',
        display: 'flex', flexDirection: 'column', borderRadius: m ? 24 : 26,
        background: BD.paper, border: '1px solid ' + BD.paperLine, boxShadow: BD.shadow,
        animation: rm ? 'none' : closing ? 'skOut .28s ease-in both' : `skPop .45s ${EASE} both`,
      }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 40, overflow: 'hidden', borderRadius: `${m ? 24 : 26}px ${m ? 24 : 26}px 0 0`, pointerEvents: 'none' }}>
          <Bunting count={m ? 9 : 12} height={m ? 15 : 17} rm={rm} />
        </div>
        <div style={{ flexShrink: 0, height: m ? 54 : 60, display: 'flex', alignItems: 'flex-end', padding: m ? '0 8px 0 16px' : '0 12px 0 26px' }}>
          <span style={{ padding: '6px 10px', borderRadius: 999, background: BD.gold, font: '600 11px/1 var(--font-mono)', letterSpacing: '.08em', color: BD.ink }}>
            {date}
          </span>
        </div>
        <button type="button" onClick={onClose} aria-label={t('birthday.close')} style={{
          ...S.btnReset, position: 'absolute', top: m ? 18 : 22, right: m ? 8 : 12, zIndex: 4, width: 44, height: 44,
        }}>
          <span style={{
            width: 32, height: 32, borderRadius: 999, background: BD.chip, border: '1px solid ' + BD.chipLine,
            display: 'grid', placeItems: 'center', font: '500 16px/1 var(--font-sans)', color: BD.deep,
          }}>×</span>
        </button>

        {/* Bánh kem: đứng yên cả hai mặt, chỉ nến tắt và confetti bung ra từ ngọn nến. */}
        <div style={{ flexShrink: 0, position: 'relative', display: 'grid', placeItems: 'center', paddingTop: m ? 4 : 6 }}>
          <span style={{
            position: 'absolute', left: '50%', top: '52%', width: cakeSize * 1.6, height: cakeSize * 1.1, transform: 'translate(-50%,-50%)',
            borderRadius: '50%', pointerEvents: 'none', transition: 'opacity .6s ease', opacity: !own || phase === 'open' ? 1 : 0.55,
            background: 'radial-gradient(closest-side, rgba(255,205,110,.42), rgba(255,205,110,0))',
          }} />
          <span style={{ position: 'relative', display: 'block', animation: rm || !back ? 'none' : 'skFloat 3s ease-in-out .4s infinite' }}>
            <Cake size={cakeSize} lit={!own || phase === 'open'} rm={rm} />
          </span>
          {/* Tâm vụ nổ = ngang ngọn nến (y ≈ 15/140 cỡ bánh) cộng phần đệm trên. */}
          {back && <Burst seed={star.id.length + 7} top={(m ? 4 : 6) + cakeSize * 0.11} rm={rm} />}
        </div>

        <div style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', scrollbarWidth: 'none' }}>
          {!back ? (
            <div key="front" style={{
              display: 'flex', flexDirection: 'column', gap: 10, padding: m ? '8px 20px 18px' : '10px 28px 20px',
              transition: 'opacity .3s ease', opacity: phase === 'open' ? 1 : 0.35,
            }}>
              <span style={{ font: `600 ${m ? 10.5 : 11}px/1 var(--font-mono)`, letterSpacing: '.14em', textTransform: 'uppercase', color: BD.accent, textAlign: 'center' }}>
                {t(own ? 'birthday.hint' : 'wishes.overline')}
              </span>
              <span style={{ ...S.title(m), textAlign: 'center', marginBottom: 4 }}>{own ? t('birthday.cardTitle') : name}</span>
              {!own && <Compose m={m} name={name} value={wish} saved={saved} onChange={setWish} />}
              {own && <>
              <span style={{ font: `600 ${m ? 13.5 : 14.5}px/1.3 var(--font-sans)`, color: BD.soft }}>{t('birthday.dear', { name })}</span>
              <span style={{ font: `600 ${m ? 18 : 21}px/1.3 var(--font-display)`, letterSpacing: '-0.005em', color: BD.title }}>
                <Segs segs={msg.lead} />
              </span>
              {msg.body.map((p, i) => (
                <span key={i} style={{ font: `400 ${m ? 14 : 15}px/1.65 var(--font-sans)`, color: BD.body }}><Segs segs={p} /></span>
              ))}
              {msg.close && (
                <div style={{
                  position: 'relative', margin: '6px 0 4px', padding: m ? '16px 18px' : '18px 22px', borderRadius: 16,
                  background: BD.box, border: '1px solid ' + BD.boxLine, font: `500 ${m ? 14.5 : 15.5}px/1.55 var(--font-sans)`, color: BD.deep,
                }}>
                  <Sparkle style={{ position: 'absolute', top: -9, left: 14 }} size={18} rm={rm} />
                  <Sparkle style={{ position: 'absolute', bottom: -7, right: 18 }} size={13} rm={rm} delay={0.6} />
                  <Segs segs={msg.close} />
                </div>
              )}
              <span style={{ ...S.sign, alignSelf: 'flex-end' }}>— {club}</span>
              </>}
            </div>
          ) : (
            <div key="back" style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: m ? 10 : 12,
              padding: m ? '6px 20px 18px' : '8px 28px 20px', animation: rm ? 'none' : `bdRise .5s ${EASE} .15s both`,
            }}>
              <span style={{ font: `600 ${m ? 10.5 : 11}px/1 var(--font-mono)`, letterSpacing: '.14em', textTransform: 'uppercase', color: BD.accent }}>
                {t(own ? 'birthday.wishOverline' : 'wishes.sentOverline')}
              </span>
              <span style={{ ...S.title(m), lineHeight: 1.08, textWrap: 'balance' }}>{t(own ? 'birthday.finalTitle' : 'wishes.sentTitle', { name })}</span>
              <span style={{ font: `400 ${m ? 14 : 15}px/1.6 var(--font-sans)`, color: BD.body, maxWidth: m ? 280 : 340 }}>
                {own ? <Segs segs={final} /> : t('wishes.sentText', { name })}
              </span>
              <span style={S.sign}>{club} · {date}</span>
              {phase === 'final' && own && <Received m={m} rows={got} nameOf={nameOf} />}
            </div>
          )}
        </div>

        <div style={{ flexShrink: 0, display: 'flex', padding: m ? '12px 16px 14px' : '14px 24px 18px', borderTop: '1px solid ' + BD.footLine }}>
          {phase === 'final' ? (
            <button type="button" onClick={onClose} style={{ ...S.ghost, flex: '1 0 auto', height: 48 }}>
              {t(own ? 'birthday.thanks' : 'birthday.done')}
            </button>
          ) : !own && phase === 'open' ? (
            <button type="button" onClick={sendWish} disabled={sending || !wish.trim() || wish.trim() === saved}
              style={{ ...S.cta, flex: '1 0 auto', height: 48, opacity: sending || !wish.trim() || wish.trim() === saved ? 0.55 : 1 }}>
              {sending ? t('wishes.sending') : t(!saved ? 'wishes.send' : wish.trim() === saved ? 'wishes.sentBadge' : 'wishes.update')}
            </button>
          ) : (
            <button type="button" onClick={blow} disabled={phase !== 'open'} style={{ ...S.cta, flex: '1 0 auto', height: 48, opacity: phase === 'open' ? 1 : 0.7 }}>
              {phase === 'open' ? t('birthday.blow') : t(own ? 'birthday.wishing' : 'wishes.sentBadge')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/* ============================ LỜI CHÚC ============================ */

const PRESETS = ['wishes.preset0', 'wishes.preset1', 'wishes.preset2']

/** Người khác: chọn câu có sẵn hoặc tự viết. Đã gửi rồi thì hiện sẵn để sửa. Gửi bằng nút cuối thiệp. */
function Compose({ m, name, value, saved, onChange }) {
  return (
    <div style={{ alignSelf: 'stretch', display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'left' }}>
      <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, font: `600 ${m ? 12.5 : 13}px/1.3 var(--font-sans)`, color: BD.soft }}>
        {t('wishes.pick')}
        {saved && <span style={{ flexShrink: 0, padding: '4px 8px', borderRadius: 999, background: BD.chip, border: '1px solid ' + BD.chipLine, font: '600 11px/1 var(--font-sans)', color: BD.deep }}>{t('wishes.sentBadge')}</span>}
      </span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {PRESETS.map((k) => {
          const txt = t(k, { name })
          const on = value.trim() === txt
          return (
            <button key={k} type="button" onClick={() => onChange(txt)} style={{
              ...S.btnReset, padding: '7px 11px', borderRadius: 999, textAlign: 'left', whiteSpace: 'normal',
              border: '1px solid ' + (on ? BD.gold : BD.chipLine), background: on ? BD.hl : '#FFFFFF',
              font: `500 ${m ? 12 : 12.5}px/1.3 var(--font-sans)`, color: BD.body,
            }}>{txt}</button>
          )
        })}
      </div>
      <textarea value={value} onChange={(e) => onChange(e.target.value)} maxLength={300} rows={3}
        placeholder={t('wishes.placeholder')} aria-label={t('wishes.title', { name })} style={{
          width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: '10px 12px', borderRadius: 12,
          border: '1px solid ' + BD.chipLine, background: '#FFFFFF', color: BD.title, outline: 'none',
          font: '400 16px/1.45 var(--font-sans)',
        }} />
      <span style={{ alignSelf: 'flex-end', font: '500 11px/1 var(--font-mono)', color: BD.soft }}>{value.length}/300 · {t('wishes.private')}</span>
    </div>
  )
}

/** Chủ thiệp: lời chúc đã nhận năm nay. `rows` null = đang tải. */
function Received({ m, rows, nameOf }) {
  return (
    <div style={{ alignSelf: 'stretch', display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6, paddingTop: 14, borderTop: '1px dashed ' + BD.chipLine, textAlign: 'left' }}>
      <span style={{ font: `600 ${m ? 13 : 13.5}px/1.3 var(--font-sans)`, color: BD.title }}>
        {rows ? t('wishes.gotTitle', { n: rows.length }) : t('wishes.loading')}
      </span>
      {rows && !rows.length && <span style={{ font: '400 13px/1.5 var(--font-sans)', color: BD.soft }}>{t('wishes.gotEmpty')}</span>}
      {(rows || []).map((r) => (
        <div key={r.id} style={{ padding: '10px 12px', borderRadius: 12, background: BD.chip, border: '1px solid ' + BD.chipLine }}>
          <div style={{ font: '600 12px/1.2 var(--font-sans)', color: BD.deep, marginBottom: 4 }}>{nameOf(r.from_member)}</div>
          <div style={{ font: '400 14px/1.5 var(--font-sans)', color: BD.body, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.text}</div>
        </div>
      ))}
    </div>
  )
}

/* ============================ HÌNH VẼ ============================ */

/** Bánh kem 2 tầng, 3 nến. `lit` = nến đang cháy; tắt thì ngọn lửa co lại và khói bay lên. */
function Cake({ size, lit, rm }) {
  const uid = useId().replace(/[^\w-]/g, '')
  const g = (n) => `bd${n}${uid}`
  const candles = [[50, '#7CD3C8'], [70, '#B9A7FF'], [90, '#FF8FA3']]
  const drip = (x0, x1, y, depth) => {
    const n = 7, w = (x1 - x0) / n
    let d = `M${x0} ${y + 6} Q${x0} ${y} ${x0 + 6} ${y} H${x1 - 6} Q${x1} ${y} ${x1} ${y + 6} V${y + 8}`
    for (let i = n; i > 0; i--) {
      const xa = x0 + i * w, xm = xa - w / 2, deep = y + 8 + (i % 2 ? depth : depth * 0.45)
      d += ` Q${xa} ${y + 14} ${xm + w * 0.2} ${deep} Q${xm} ${deep + 3} ${xm - w * 0.2} ${deep} Q${xa - w} ${y + 14} ${xa - w} ${y + 8}`
    }
    return d + ' Z'
  }
  const sprinkles = useMemo(() => {
    const r = rng(77)
    return Array.from({ length: 16 }, (_, i) => {
      const top = i < 7
      const x = top ? 42 + r() * 56 : 28 + r() * 84, y = top ? 62 + r() * 8 : 90 + r() * 12
      return <rect key={i} x={x} y={y} width={4.5} height={1.8} rx={0.9} fill={CONFETTI[i % CONFETTI.length]} transform={`rotate(${(r() * 160 - 80).toFixed(0)} ${x} ${y})`} />
    })
  }, [])
  return (
    <svg viewBox="0 0 140 120" width={size} height={size * (120 / 140)} style={{ display: 'block', overflow: 'visible' }} aria-hidden="true">
      <defs>
        <linearGradient id={g('t1')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFB8C6" /><stop offset="1" stopColor="#F2899F" />
        </linearGradient>
        <linearGradient id={g('t2')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE7B4" /><stop offset="1" stopColor="#F7C86E" />
        </linearGradient>
        <radialGradient id={g('fl')} cx="50%" cy="70%" r="65%">
          <stop offset="0" stopColor="#FFFBE0" /><stop offset=".45" stopColor="#FFD45C" /><stop offset="1" stopColor="#FF8A3D" />
        </radialGradient>
      </defs>
      {/* đĩa */}
      <ellipse cx="70" cy="111" rx="60" ry="7" fill="#E9D5B4" />
      <ellipse cx="70" cy="108.5" rx="54" ry="5" fill="#FBF0DC" />
      {/* tầng dưới */}
      <rect x="20" y="76" width="100" height="32" rx="8" fill={`url(#${g('t1')})`} />
      <rect x="20" y="96" width="100" height="3.5" fill="rgba(255,255,255,.4)" />
      <path d={drip(20, 120, 76, 9)} fill="#FFF7EC" />
      {/* tầng trên */}
      <rect x="36" y="50" width="68" height="28" rx="7" fill={`url(#${g('t2')})`} />
      <path d={drip(36, 104, 50, 7)} fill="#FFD9E1" />
      {sprinkles}
      {/* nến */}
      {candles.map(([x, c], i) => (
        <g key={x}>
          <rect x={x - 3.5} y="26" width="7" height="25" rx="2.5" fill={c} />
          <path d={`M${x - 3.5} 32 l7 -4 M${x - 3.5} 40 l7 -4 M${x - 3.5} 48 l7 -4`} stroke="rgba(255,255,255,.75)" strokeWidth="1.8" />
          <line x1={x} y1="26" x2={x} y2="21.5" stroke="#4A3A2A" strokeWidth="1.3" strokeLinecap="round" />
          <g transform={`translate(${x} 21)`}>
            <g style={{ transformBox: 'fill-box', transformOrigin: '50% 100%', transition: 'transform .35s ease-in, opacity .35s ease-in', transform: lit ? 'none' : 'scale(.1)', opacity: lit ? 1 : 0 }}>
              <circle cx="0" cy="-6" r="9" fill="rgba(255,200,90,.35)" />
              <g style={{ transformBox: 'fill-box', transformOrigin: '50% 100%', animation: rm ? 'none' : `bdFlicker ${(0.7 + i * 0.13).toFixed(2)}s ease-in-out ${(i * 0.17).toFixed(2)}s infinite alternate` }}>
                <path d="M0 -13 C 5 -7 6 -2 0 2 C -6 -2 -5 -7 0 -13 Z" fill={`url(#${g('fl')})`} />
              </g>
            </g>
            {!lit && !rm && (
              <path d="M0 0 C -4 -5 4 -9 0 -14 C -4 -19 3 -23 0 -28" fill="none" stroke="#BFAF99" strokeWidth="1.8" strokeLinecap="round"
                style={{ opacity: 0, animation: `bdSmoke 1.6s ease-out ${(i * 0.12).toFixed(2)}s both` }} />
            )}
          </g>
        </g>
      ))}
    </svg>
  )
}

/** Dây cờ đuôi nheo vắt ngang mép trên, khẽ đung đưa. */
function Bunting({ count, height, rm }) {
  const w = 100 / count
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" width="100%" height={height} aria-hidden="true" style={{
      position: 'absolute', left: 0, top: 0, display: 'block', pointerEvents: 'none',
      transformOrigin: '50% 0', animation: rm ? 'none' : 'bdSway 4s ease-in-out infinite',
    }}>
      <path d={`M0 1.5 Q50 ${height * 0.38} 100 1.5`} fill="none" stroke="rgba(255,230,180,.7)" strokeWidth="0.5" vectorEffect="non-scaling-stroke" />
      {Array.from({ length: count }, (_, i) => {
        const x = i * w + w * 0.1, mid = x + w * 0.4, k = (mid - 50) / 50
        const y = 1.5 + (1 - k * k) * height * 0.19
        return <path key={i} d={`M${x} ${y} L${x + w * 0.8} ${y} L${mid} ${y + height * 0.62} Z`} fill={CONFETTI[i % CONFETTI.length]} opacity=".92" />
      })}
    </svg>
  )
}

/** Confetti rơi chậm (giấy chữ nhật + chấm tròn). Giảm chuyển động thì đứng yên. */
function Confetti({ seed, count, fall, scale = 1, rm }) {
  const kids = useMemo(() => {
    const r = rng(seed * 991 + count * 37 + fall)
    return Array.from({ length: count }, (_, i) => {
      const round = r() > 0.72, w = (round ? 6 : 5 + r() * 4) * scale, h = round ? w : (9 + r() * 6) * scale
      const dur = 6 + r() * 6, delay = -r() * dur, left = r() * 100, top = r() * 90
      const drift = r() * 120 - 50, rot = r() * 720 + 180
      return (
        <span key={i} style={{
          position: 'absolute', left: left + '%', top: rm ? top + '%' : -20, width: w, height: h,
          borderRadius: round ? '50%' : 2, background: CONFETTI[i % CONFETTI.length], opacity: rm ? 0.7 : 0.9,
          '--drift': drift + 'px', '--rot': rot + 'deg', '--fall': fall + 'px',
          animation: rm ? 'none' : `skFall ${dur.toFixed(2)}s linear ${delay.toFixed(2)}s infinite`,
          transform: rm ? `rotate(${rot}deg)` : undefined,
        }} />
      )
    })
  }, [seed, count, fall, scale, rm])
  return <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>{kids}</div>
}

/** Confetti bung ra từ ngọn nến lúc thổi xong + vòng sáng + chớp vàng. */
function Burst({ seed, top, rm }) {
  const kids = useMemo(() => {
    if (rm) return []
    const r = rng(seed * 131 + 9)
    const out = Array.from({ length: 34 }, (_, i) => {
      const a = (i / 34) * Math.PI * 2 + (r() - 0.5) * 0.3, dist = 120 + r() * 90, round = r() > 0.7
      const w = round ? 7 : 6 + r() * 3, h = round ? w : 10 + r() * 5
      return (
        <span key={i} style={{
          position: 'absolute', left: -w / 2, top: -h / 2, width: w, height: h, borderRadius: round ? '50%' : 2,
          background: CONFETTI[i % CONFETTI.length],
          '--dx': (Math.cos(a) * dist).toFixed(1) + 'px', '--dy': (Math.sin(a) * dist * 0.8 - 20).toFixed(1) + 'px', '--rot': (r() * 900 - 450).toFixed(0) + 'deg',
          animation: `skBurst ${(1 + r() * 0.5).toFixed(2)}s cubic-bezier(.12,.75,.3,1) ${(r() * 0.08).toFixed(2)}s both`,
        }} />
      )
    })
    out.push(<span key="ring" style={{
      position: 'absolute', left: 0, top: 0, width: 44, height: 44, borderRadius: '50%', border: '2px solid rgba(245,174,60,.9)',
      boxShadow: '0 0 18px rgba(245,174,60,.5)', animation: 'skRing .85s cubic-bezier(.2,.7,.3,1) both',
    }} />)
    return out
  }, [seed, rm])
  if (rm) return null
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 3 }}>
      <span style={{
        position: 'absolute', inset: '-40px -20px', animation: 'skFlash 1s ease-out both',
        background: `radial-gradient(240px 200px at 50% ${top + 40}px, rgba(255,210,120,.5), rgba(255,210,120,0) 70%)`,
      }} />
      <div style={{ position: 'absolute', left: '50%', top, width: 0, height: 0 }}>{kids}</div>
    </div>
  )
}

/** Ngôi sao lấp lánh 4 cánh trang trí khung lời chúc. */
function Sparkle({ size, style, rm, delay = 0 }) {
  return (
    <svg viewBox="-10 -10 20 20" width={size} height={size} aria-hidden="true" style={{ ...style, overflow: 'visible' }}>
      <path d="M0 -10 C 1 -2 2 -1 10 0 C 2 1 1 2 0 10 C -1 2 -2 1 -10 0 C -2 -1 -1 -2 0 -10 Z" fill={BD.gold}
        style={{ transformBox: 'fill-box', transformOrigin: 'center', animation: rm ? 'none' : `skTwinkle 2.4s ease-in-out ${delay}s infinite` }} />
    </svg>
  )
}

const S = {
  btnReset: {
    appearance: 'none', border: 0, margin: 0, padding: 0, background: 'transparent', cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center', userSelect: 'none',
  },
  cta: {
    appearance: 'none', border: 0, margin: 0, padding: 0, cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap',
    display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 14,
    background: BD.cta, boxShadow: BD.ctaShadow, font: '600 15px/1 var(--font-sans)', color: BD.ink,
  },
  ghost: {
    appearance: 'none', margin: 0, cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap',
    display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 14,
    border: '1px solid ' + BD.ghostLine, background: BD.ghost, font: '600 15px/1 var(--font-sans)', color: BD.deep,
  },
  title: (m) => ({ font: `700 ${m ? 26 : 32}px/1.06 var(--font-display)`, letterSpacing: '-0.015em', color: BD.title }),
  sign: { font: '500 12px/1 var(--font-mono)', color: BD.soft },
}
