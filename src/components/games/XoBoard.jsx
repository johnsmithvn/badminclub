import { useEffect, useRef, useState } from 'react'
import { CELL } from '#components/games/CaroBoard.jsx'
import { CAP, deadlineOf, fadingOf, moving, openCell } from '#lib/games/xo.js'
import { t } from '#i18n'
import { fillBox, fillCol, fitOf, useFit } from '#components/games/chessUi.js'

/**
 * Bàn Cờ X-O 3 × 3 (bản thiết kế "Cờ X-O · Bảng phấn", 2026-12-05): khung gỗ, mặt bảng xanh, kẻ ô + quân bằng nét phấn,
 * máng phấn dưới khung; hết ván có màn kết thúc phủ mặt bảng (chữ phấn to + nút). Luật ở lib/games/xo.js.
 * Chế độ 3 quân di chuyển: đủ quân thì bấm một quân của mình (vòng vàng) rồi bấm ô trống để nhấc sang.
 * Chế độ quân cũ biến mất: quân sắp mất của người tới lượt hiện mờ.
 * Đồng hồ lượt (0109): thanh giờ dưới bàn; hết giờ máy tự báo { timeout }, server so giờ rồi cho mất lượt.
 * X-O lồng (0113): bàn 9 × 9 chia 9 bàn con (UltSvg) — bàn con được đánh có viền vàng, bàn con thắng phủ quân to.
 */
const N = 3
const SPAN = N * CELL
const SYM = ['X', 'O']

// Bảng phấn là "vật": màu viết cứng, giữ nguyên ở sáng / tối (DESIGN.md §2.4). Thanh giờ / chữ dưới bàn vẫn dùng token.
const XO = {
  wood: 'linear-gradient(180deg, #8E6038, #6A4323)',
  slate: 'radial-gradient(60% 40% at 26% 22%, rgba(255,255,255,.07), transparent 70%), radial-gradient(70% 50% at 78% 80%, rgba(255,255,255,.05), transparent 70%), #2A4B3F',
  board: '#2A4B3F',
  chalk: 'rgba(243,241,231,.78)',
  thin: 'rgba(243,241,231,.3)',
  faint: 'rgba(243,241,231,.5)',
  white: '#F3F1E7',
  gold: '#FFE278',
  goldLine: 'rgba(255,226,120,.85)',
}
const INK = ['#F6A26B', '#8EC8F2'] // phấn cam = X, phấn xanh = O
const GLYPH = ['M5 5.5Q12 12 19 18.5M18.5 5Q11.5 12.5 5.5 19', 'M12 4.5c4.3 0 7.5 3 7.5 7.5s-3.2 7.5-7.5 7.5-7.5-3.1-7.5-7.5 2.9-6.9 6.7-7.4']

/** Quân X / O nét phấn, tâm (x, y), cạnh `s` (đơn vị bàn). */
function Chalk({ seat, x, y, s = CELL * 0.66, ghost, pop }) {
  const style = pop ? { transformBox: 'fill-box', transformOrigin: 'center', animation: 'gamePop var(--dur-slow) var(--ease-standard) both' } : undefined
  return (
    <g transform={`translate(${x - s / 2} ${y - s / 2}) scale(${s / 24})`} opacity={ghost ? 0.3 : 1}>
      <path d={GLYPH[seat]} fill="none" stroke={INK[seat]} strokeWidth={2.5} strokeLinecap="round" style={style} />
    </g>
  )
}

/** Nét phấn kẻ ô: hơi cong (`bow`), hai đầu không chạm mép — như vẽ tay. */
const chalkLine = (x1, y1, x2, y2, bow) => `M${x1} ${y1} Q${(x1 + x2) / 2 + bow} ${(y1 + y2) / 2 + bow} ${x2} ${y2}`

/**
 * Khung gỗ + mặt bảng `side` px + máng phấn; `k` = tỉ lệ co của cả khung. Hết ván (`end`): màn kết thúc phủ mặt bảng —
 * chữ phấn to, nút của phòng (BotRoom: Ván mới) + "Xem bàn cờ" (ẩn đi tới nước sau để nhìn lại thế cờ).
 */
function Slate({ side, k, end, onPeek, children }) {
  const pad = Math.round(18 * k)
  const btn = (main) => ({
    padding: '10px 18px', borderRadius: 10, font: '700 14px/1 var(--font-sans)', cursor: 'pointer',
    ...(main ? { background: XO.gold, color: '#2A2200', border: '1px solid ' + XO.gold } : { background: 'transparent', color: XO.white, border: '1px solid rgba(243,241,231,.4)' }),
  })
  return (
    <div style={{ position: 'relative', padding: `${pad}px ${pad}px ${Math.round(30 * k)}px`, borderRadius: 10, background: XO.wood, boxShadow: '0 30px 60px -28px rgba(0,0,0,.85), inset 0 2px 0 rgba(255,255,255,.18)' }}>
      <div style={{ position: 'relative', width: side, height: side, borderRadius: 3, background: XO.slate, boxShadow: 'inset 0 0 40px rgba(0,0,0,.35)' }}>
        {children}
        {end && (
          <div role="status" style={{
            position: 'absolute', inset: 0, borderRadius: 3, background: 'rgba(24,44,36,.8)', display: 'flex', flexDirection: 'column', alignItems: 'center',
            justifyContent: 'center', gap: Math.round(16 * k), padding: 16, textAlign: 'center', animation: 'chOverIn .4s ease-out .5s both',
          }}>
            <span style={{ font: `italic 800 ${Math.round(48 * k)}px/1.1 var(--font-display)`, color: end.tone, textShadow: `0 0 22px ${end.tone}` }}>{end.text}</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              {(end.actions || []).map((x) => <button key={x.key} type="button" onClick={x.on} style={btn(true)}>{x.label}</button>)}
              <button type="button" onClick={onPeek} style={btn(false)}>{t('games.chess.viewBoard')}</button>
            </div>
          </div>
        )}
      </div>
      <div aria-hidden="true" style={{ position: 'absolute', left: 30 * k, right: 30 * k, bottom: 9 * k, height: 12 * k, display: 'flex', alignItems: 'center', gap: 10 * k }}>
        {[[34, XO.white], [22, INK[0]], [28, INK[1]]].map(([w, c]) => <span key={c} style={{ width: w * k, height: 7 * k, borderRadius: 4, background: c }} />)}
        <span style={{ flex: 1 }} />
        <span style={{ width: 64 * k, height: 12 * k, borderRadius: 3, background: 'linear-gradient(180deg, #3b3f4a 0 45%, #c9b89a 45%)' }} />
      </div>
    </div>
  )
}

/** Đồng hồ máy, nhích 10 lần mỗi giây khi lượt có hạn giờ (lượt chỉ 3 giây nên cần mịn hơn các bàn khác). */
function useNow(on) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return undefined
    const id = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(id)
  }, [on])
  return now
}

export default function XoBoard({ state, mySeat, canMove, onMove, result, names, overActions }) {
  const { board, last, line, mode } = state
  const [hover, setHover] = useState(null)
  const [peek, setPeek] = useState(-1) // số nước lúc bấm "Xem bàn cờ" — đi lại / ván sau là màn kết thúc hiện lại
  const [pick, setPick] = useState({ ply: -1, from: null }) // quân đang chọn để nhấc — gắn với số nước, sang nước mới tự bỏ
  const from = pick.ply === state.ply ? pick.from : null

  // Đồng hồ lượt → tự báo { timeout }: người tới lượt báo trước, đối thủ chờ thêm (phòng khi máy kia đã tắt).
  // Server đo bằng giờ của nó; chưa tới thì im lặng (games.err.notYet), mỗi 1,5 giây thử lại.
  const due = deadlineOf(state)
  const now = useNow(due != null)
  const sent = useRef('')
  useEffect(() => {
    if (due == null || mySeat == null) return
    const at = due + (state.turn === mySeat ? 250 : 900)
    if (now < at) return
    const tag = state.ply + ':' + Math.floor((now - at) / 1500)
    if (sent.current === tag) return
    sent.current = tag
    onMove({ timeout: true })
  }, [due, mySeat, now, state.turn, state.ply, onMove])
  const leftMs = due != null ? Math.max(0, due - now) : null
  const lifting = canMove && moving(state, mySeat)
  const fading = state.over ? null : fadingOf(state, state.turn)
  const win = new Set(line || [])
  const center = (i) => [(i % N) * CELL + CELL / 2, Math.floor(i / N) * CELL + CELL / 2]

  const cellAt = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    const c = Math.floor(((e.clientX - box.left) / box.width) * N)
    const r = Math.floor(((e.clientY - box.top) / box.height) * N)
    return r < 0 || c < 0 || r >= N || c >= N ? null : r * N + c
  }
  const tap = (e) => {
    if (!canMove) return
    const i = cellAt(e)
    if (i == null) return
    if (lifting) {
      if (board[i] === mySeat) setPick({ ply: state.ply, from: i === from ? null : i })
      else if (board[i] == null && from != null) { setPick({ ply: -1, from: null }); onMove({ from, to: i }) }
      return
    }
    if (board[i] == null) { setHover(null); onMove({ i }) }
  }
  const ghostOk = (i) => i != null && board[i] == null && (!lifting || from != null)

  const skipped = last?.skip && !state.over ? t('games.xo.skipped', { who: SYM[last.seat] }) : ''
  const ult = mode === 'ultimate'
  const left = (mode === 'move' || mode === 'vanish') && !state.over ? CAP - Math.floor(state.ply / 2) : null
  // Màn chơi không cuộn: bàn + khung gỗ co theo chiều chật hơn của ô bàn (chessUi.js → useFit); khung rộng thì bàn to ra tới `max`.
  const max = ult ? 600 : 460
  const [fit, , area] = useFit(max + 36)
  const k = fitOf(area, max + 36, max + 48)
  const side = k * max
  // Kết quả: phòng / BotRoom đưa `result` (cả xin thua, hết giờ); thiếu thì suy từ state.
  const res = result ?? (state.over ? (state.winner != null ? { winners: [state.winner] } : { draw: true }) : null)
  const won = res && !res.draw && (res.winners || []).includes(mySeat)
  const end = res && peek !== state.ply && {
    text: res.draw ? t('games.draw') : mySeat != null ? t(won ? 'games.youWin' : 'games.youLose')
      : t('games.win', { name: (res.winners || []).map((w) => names?.[w] || SYM[w]).join(', ') }),
    tone: res.draw ? XO.white : won || mySeat == null ? XO.gold : INK[0],
    actions: overActions,
  }

  return (
    <div style={{ ...fillCol, gap: 8, alignItems: 'center' }}>
      <div ref={fit} style={{ ...fillBox, width: '100%' }}>
      <Slate side={side} k={k} end={end} onPeek={() => setPeek(state.ply)}>
      {ult ? <UltSvg state={state} mySeat={mySeat} canMove={canMove} onMove={onMove} /> : (
      <svg
        data-game-fx
        viewBox={`0 0 ${SPAN} ${SPAN}`}
        onClick={tap}
        onPointerMove={(e) => { if (canMove && e.pointerType === 'mouse') setHover(cellAt(e)) }}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={t('games.xo.boardAria')}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', cursor: canMove ? 'pointer' : 'default', touchAction: 'manipulation', userSelect: 'none' }}
      >
        {[...win].map((i) => (
          <rect key={'w' + i} x={(i % N) * CELL + 2} y={Math.floor(i / N) * CELL + 2} width={CELL - 4} height={CELL - 4} rx={3} fill="rgba(255,226,120,.12)" />
        ))}
        {[1, 2].map((j) => (
          <g key={j} fill="none" stroke={XO.chalk} strokeWidth={1.1} strokeLinecap="round">
            <path d={chalkLine(j * CELL, 2.5 + j * 0.4, j * CELL + (j === 1 ? 0.5 : -0.4), SPAN - 2.8, j === 1 ? 0.7 : -0.5)} />
            <path d={chalkLine(2.6 + j * 0.3, j * CELL, SPAN - 2.4, j * CELL + (j === 1 ? -0.4 : 0.5), j === 1 ? -0.6 : 0.5)} />
          </g>
        ))}
        {last && [last.i, last.from].filter((i) => i != null).map((i) => (
          <circle key={'l' + i} cx={center(i)[0]} cy={center(i)[1]} r={CELL * 0.42} fill="none" stroke={XO.faint} strokeWidth={0.6} strokeDasharray="2.4 2.4" opacity={i === last.i ? 1 : 0.5} />
        ))}
        {from != null && <circle cx={center(from)[0]} cy={center(from)[1]} r={CELL * 0.44} fill="none" stroke={XO.gold} strokeWidth={1.2} />}
        {ghostOk(hover) && mySeat != null && <Chalk seat={mySeat} x={center(hover)[0]} y={center(hover)[1]} ghost />}
        {board.map((v, i) => v != null && (
          <g key={i} opacity={i === fading ? 0.35 : 1}>
            <Chalk seat={v} x={center(i)[0]} y={center(i)[1]} pop={i === last?.i} />
          </g>
        ))}
        {line?.length > 1 && (
          <path d={chalkLine(center(line[0])[0], center(line[0])[1], center(line[2])[0], center(line[2])[1], 0.8)}
            fill="none" stroke={XO.gold} strokeWidth={2.2} strokeLinecap="round" opacity={0.9} />
        )}
      </svg>
      )}
      </Slate>
      </div>
      {/* Thanh giờ của lượt đang đi: cạn dần, đỏ khi còn dưới 1 giây. Phòng không tính giờ / chưa có nước đầu thì không vẽ. */}
      {leftMs != null && (
        <div role="timer" aria-label={t('games.xo.timerAria')} style={{ width: side, flexShrink: 0, height: 4, borderRadius: 99, background: 'var(--border-default)', overflow: 'hidden' }}>
          <div style={{
            width: Math.min(100, (leftMs / (state.time * 1000)) * 100) + '%', height: '100%', borderRadius: 99,
            background: leftMs <= 1000 ? 'var(--status-incident-fg)' : 'var(--status-delivered-fg)', transition: 'width .1s linear',
          }} />
        </div>
      )}
      <span style={{ font: 'var(--type-caption)', color: 'var(--text-muted)', textAlign: 'center', minHeight: 18, flexShrink: 0 }}>
        {[left != null && t('games.xo.turnsLeft', { n: left }), skipped].filter(Boolean).join(' · ')}
      </span>
    </div>
  )
}

/**
 * Bàn X-O lồng: ô i = bàn con b × 9 + ô k trong bàn con → hàng floor(b / 3) × 3 + floor(k / 3), cột (b % 3) × 3 + k % 3.
 * Bàn con được đánh tô sáng; bàn con thắng phủ mờ + quân to; bàn con hoà phủ mờ. 3 bàn con thắng liền → gạch bàn lớn.
 */
function UltSvg({ state, mySeat, canMove, onMove }) {
  const { board, big, last, line } = state
  const [hover, setHover] = useState(null)
  const N9 = 9
  const span = N9 * CELL
  const B = 3 * CELL // cạnh một bàn con
  const rc = (i) => {
    const b = Math.floor(i / 9)
    const k = i % 9
    return [Math.floor(b / 3) * 3 + Math.floor(k / 3), (b % 3) * 3 + (k % 3)]
  }
  const center = (i) => { const [r, c] = rc(i); return [c * CELL + CELL / 2, r * CELL + CELL / 2] }
  const bigAt = (b) => [(b % 3) * B, Math.floor(b / 3) * B]
  const cellAt = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    const c = Math.floor(((e.clientX - box.left) / box.width) * N9)
    const r = Math.floor(((e.clientY - box.top) / box.height) * N9)
    if (r < 0 || c < 0 || r >= N9 || c >= N9) return null
    return (Math.floor(r / 3) * 3 + Math.floor(c / 3)) * 9 + (r % 3) * 3 + (c % 3)
  }
  const live = canMove && !state.over
  const tap = (e) => {
    if (!live) return
    const i = cellAt(e)
    if (i != null && openCell(state, i)) { setHover(null); onMove({ i }) }
  }
  return (
    <svg
      data-game-fx
      viewBox={`0 0 ${span} ${span}`}
      onClick={tap}
      onPointerMove={(e) => { if (live && e.pointerType === 'mouse') setHover(cellAt(e)) }}
      onPointerLeave={() => setHover(null)}
      role="img"
      aria-label={t('games.xo.boardAriaUlt')}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', cursor: live ? 'pointer' : 'default', touchAction: 'manipulation', userSelect: 'none' }}
    >
      {/* Bàn con được đánh (lượt của mình): viền phấn vàng */}
      {live && big.map((v, b) => v == null && (state.next < 0 || state.next === b) && (
        <rect key={'a' + b} x={bigAt(b)[0] + 4} y={bigAt(b)[1] + 4} width={B - 8} height={B - 8} rx={4} fill="rgba(255,226,120,.06)" stroke={XO.goldLine} strokeWidth={1.4} />
      ))}
      {last?.i != null && (
        <circle cx={center(last.i)[0]} cy={center(last.i)[1]} r={CELL * 0.4} fill="none" stroke={XO.faint} strokeWidth={0.6} strokeDasharray="2.4 2.4" />
      )}
      {/* Ô trong bàn con: phấn mảnh, đứt quãng giữa các bàn con; ranh bàn lớn: phấn đậm vẽ tay */}
      {[1, 2, 4, 5, 7, 8].map((j) => [0, 1, 2].map((b) => (
        <g key={j + '-' + b} stroke={XO.thin} strokeWidth={0.8}>
          <line x1={b * B + 7} y1={j * CELL} x2={b * B + B - 7} y2={j * CELL} />
          <line x1={j * CELL} y1={b * B + 7} x2={j * CELL} y2={b * B + B - 7} />
        </g>
      )))}
      {[1, 2].map((j) => (
        <g key={'L' + j} fill="none" stroke={XO.chalk} strokeWidth={2} strokeLinecap="round">
          <path d={chalkLine(j * B, 4, j * B + (j === 1 ? 0.8 : -0.6), span - 5, j === 1 ? 1 : -0.8)} />
          <path d={chalkLine(5, j * B, span - 4, j * B + (j === 1 ? -0.6 : 0.8), j === 1 ? -0.8 : 1)} />
        </g>
      ))}
      {hover != null && mySeat != null && openCell(state, hover) && <Chalk seat={mySeat} x={center(hover)[0]} y={center(hover)[1]} ghost />}
      {board.map((v, i) => v != null && <Chalk key={i} seat={v} x={center(i)[0]} y={center(i)[1]} pop={i === last?.i} />)}
      {/* Bàn con đã xong: phủ mờ màu bảng; thắng thì vẽ quân phấn to */}
      {big.map((v, b) => v != null && (
        <g key={'b' + b}>
          <rect x={bigAt(b)[0] + 3} y={bigAt(b)[1] + 3} width={B - 6} height={B - 6} rx={4} fill={XO.board} opacity={v === 2 ? 0.5 : 0.62} />
          {v !== 2 && <Chalk seat={v} x={bigAt(b)[0] + B / 2} y={bigAt(b)[1] + B / 2} s={B * 0.82} pop={Math.floor((last?.i ?? -1) / 9) === b} />}
        </g>
      ))}
      {line?.length > 1 && (
        <path d={chalkLine(bigAt(line[0])[0] + B / 2, bigAt(line[0])[1] + B / 2, bigAt(line[2])[0] + B / 2, bigAt(line[2])[1] + B / 2, 1.5)}
          fill="none" stroke={XO.gold} strokeWidth={4} strokeLinecap="round" opacity={0.9} />
      )}
    </svg>
  )
}
