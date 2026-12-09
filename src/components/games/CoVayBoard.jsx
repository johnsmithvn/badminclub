import { useId, useMemo, useState } from 'react'
import { t } from '#i18n'
import cv, { areaOf, around, capOf, groupOf, KOMI, place } from '#lib/games/covay.js'
import { G } from '#components/games/stage.js'
import { fillBox, fillCol, mmss, overOf, rnd, useFit } from '#components/games/chessUi.js'
import { ActionRow, Bubble, OverScreen } from '#components/games/ChessStage.jsx'
import CutScene, { useCloseUp } from '#components/games/CutScene.jsx'

// Bàn Cờ vây · Bàn gỗ (bản "Cờ vây · Bàn gỗ", 2026-12-09): mặt gỗ vân, đường kẻ nâu đậm, điểm sao; quân đá Đen / Trắng
// (ghế 0 / 1) có bóng, nước vừa đi có vòng tròn màu ngược trên quân. Toạ độ chuẩn cờ vây: cột A–T bỏ chữ I, hàng đếm từ dưới.
// Bàn vẽ đúng cỡ px (SVG + lớp quân HTML) theo ô bàn như Cờ lật: ô bàn rộng thì cột thẻ người chơi bên trái (bắt được ·
// vùng · cán cân ước điểm) và toạ độ in bốn cạnh; hẹp thì thanh trên / dưới, toạ độ chỉ cạnh trên + trái — chọn cách nào
// cho bàn to hơn. Hàng nút (Đặt quân · Bỏ lượt + nút phòng) dưới bàn; màn kết thúc / Cận cảnh co theo bàn (cỡ thiết kế DESIGN).
// Máy tính: rê chuột xem trước quân + các khí của nó, bấm là đặt. Điện thoại: chạm để ngắm (quân mờ + chữ thập), chạm lại
// đúng điểm đó hoặc bấm "Đặt quân · D4" — bàn 19 × 19 trên màn nhỏ mỗi ô chỉ ~18px, một chạm dễ lệch. Bấm điểm cấm (ko, tự
// sát) thì báo lý do. Hiệu ứng suy từ state.last (key theo số nước): quân rơi xuống · nhóm còn một khí nháy đỏ · quân bị
// ăn bay khỏi bàn + chữ "Ăn N quân" · ăn từ 2 quân và bật Cận cảnh thì có cảnh xoáy (CutScene kind 'hole').
// Hết ván: ô vuông nhỏ đánh dấu đất từng bên + bảng điểm. Luật: lib/games/covay.js · server chấm: 0089.
// Màu bàn / quân viết cứng (vật thật — DESIGN.md §2.4); thẻ người chơi, nút, bảng điểm dùng token.

const MAX = 900 // bàn to nhất (px)
const SIDE = 240 // cột thẻ người chơi (bố cục rộng)
const BAR = 54 // thanh người chơi (bố cục hẹp) — cao cố định để tính cỡ bàn
const GAP = 12
const MIN_WIDE = 440 // cột thẻ cần chừng này chiều cao (2 thẻ + cán cân), thấp hơn thì dùng bố cục hẹp
const DESIGN = 588 // cỡ thiết kế của màn kết thúc / Cận cảnh — co theo bàn, không phóng to quá cỡ này
const LOW_MS = 20000 // đồng hồ dưới ngần này chuyển đỏ (như ChessStage)
const COLS = 'ABCDEFGHJKLMNOPQRST' // chữ cột, bỏ I (chuẩn cờ vây)
const STARS = {
  9: [[2, 2], [2, 6], [6, 2], [6, 6], [4, 4]],
  13: [[3, 3], [3, 9], [9, 3], [9, 9], [6, 6]],
  19: [3, 9, 15].flatMap((r) => [3, 9, 15].map((c) => [r, c])),
}
const WOOD = {
  board: ['#E6C27A', '#D8AA5E', '#C9964B'],
  grain: ['rgba(120,70,22,.08)', 'rgba(120,70,22,.05)'],
  line: '#3A2812',
  coord: '#5A3D1C',
  stone: ['radial-gradient(circle at 35% 30%,#6b6d72,#1d1e21 50%,#050506)', 'radial-gradient(circle at 35% 30%,#ffffff,#f1eee7 55%,#cbc4b6)'],
  ink: ['#1d1e21', '#ffffff'], // màu phẳng của quân (vòng nước vừa đi dùng màu ngược)
  land: ['rgba(15,15,17,.8)', 'rgba(255,255,255,.95)'],
  aim: '#00B2A9',
  gold: '#F6D58A',
  ko: '#C0392B',
}
const PILL = [{ bg: '#1d1e21', fg: '#ffffff' }, { bg: '#f1eee7', fg: '#1d1e21' }]
// Cận cảnh theo ghế vừa ăn: nền dải gỗ tối, lõi xoáy (Đen: lõi tối · Trắng: lõi sáng), quân bị ăn mang màu bên kia.
const CUT = [
  { bg: 'radial-gradient(120% 140% at 50% 50%,rgba(74,52,24,.97),rgba(18,12,6,.98))', core: 'radial-gradient(circle,#050506 0 34%,#2a2d33 46%,rgba(246,213,138,.55) 56%,transparent 70%)', dot: WOOD.stone[1] },
  { bg: 'radial-gradient(120% 140% at 50% 50%,rgba(110,80,36,.97),rgba(30,20,8,.98))', core: 'radial-gradient(circle,#fff 0 20%,#f1eee7 38%,rgba(246,213,138,.7) 52%,transparent 70%)', dot: WOOD.stone[0] },
]
const OVER_SK = { acc: WOOD.gold }
const komiText = KOMI.toLocaleString('vi-VN')
const vi = (x) => x.toLocaleString('vi-VN')

/** Một quân bán kính `r` px tại (x, y). `atari` = nhóm còn một khí (nháy đỏ). */
function Stone({ seat, r, x, y, fresh, atari, ghost }) {
  return (
    <span style={{
      position: 'absolute', left: x, top: y, width: r * 2, height: r * 2, borderRadius: '50%', transform: 'translate(-50%, -50%)', pointerEvents: 'none',
      background: WOOD.stone[seat], boxShadow: ghost ? 'none' : `${r * 0.1}px ${r * 0.18}px ${r * 0.3}px rgba(0,0,0,.45)`,
      opacity: ghost ? 0.5 : 1, animation: fresh ? 'cvDrop .45s cubic-bezier(.2,1.3,.4,1)' : undefined,
    }}>
      {atari && <span style={{ position: 'absolute', inset: -2, borderRadius: '50%', animation: 'cvAtari 1s ease-in-out infinite' }} />}
    </span>
  )
}

/** Các khí của nhóm sẽ có nếu `seat` đặt ở i (để vẽ chấm xem trước) — [] nếu nước sai. */
function libsAfter(board, n, i, seat) {
  const p = place(board, n, i, seat)
  if (!p) return []
  const libs = new Set()
  for (const x of groupOf(p.board, n, i).stones) for (const y of around(n, x)) if (p.board[y] == null) libs.add(y)
  return [...libs]
}

export default function CoVayBoard({ state, mySeat, canMove, onMove, result, names, note, clock, actions, overActions, bubbles }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const closeUp = useCloseUp()
  const [fit, , area] = useFit(DESIGN)
  const { size: n, board, last, ko, over, ply } = state
  const [hover, setHover] = useState(null)
  // Ngắm / lỗi gắn với số nước: sang nước mới thì tự bỏ, khỏi xoá trong effect.
  const [aim, setAim] = useState(null) // { i, ply }
  const [why, setWhy] = useState(null) // { i, ply, key }
  const aimAt = canMove && aim?.ply === ply ? aim.i : null
  const err = why?.ply === ply ? why.key : null
  const est = useMemo(() => areaOf(board, n), [board, n]) // vùng ước tính lúc đang chơi, hết ván là vùng chốt
  // Nhóm còn đúng một khí — nháy đỏ.
  const atari = useMemo(() => {
    const out = new Set()
    for (let i = 0; i < board.length; i++) if (board[i] != null && !out.has(i)) { const g = groupOf(board, n, i); if (g.libs === 1) g.stones.forEach((x) => out.add(x)) }
    return out
  }, [board, n])
  const stones = [0, 1].map((p) => board.filter((v) => v === p).length)
  const bottom = mySeat === 1 ? 1 : 0
  const top = 1 - bottom
  const side = (p) => t('games.covay.side' + p)
  const live = !over && !result

  // Màn chơi không cuộn: thử hai bố cục, lấy cái cho bàn to hơn (chưa đo được chiều cao thì chỉ theo bề ngang).
  const h = area.h || Infinity
  const sideSize = Math.min(MAX, area.w - SIDE - GAP, h)
  const barSize = Math.min(MAX, area.w, h - 2 * (BAR + GAP))
  const wide = sideSize > barSize && sideSize >= MIN_WIDE
  const size = Math.max(120, Math.floor(wide ? sideSize : barSize))

  // Hình học (px thật): dải toạ độ `band` ở cạnh trên + trái (bố cục rộng: cả bốn cạnh), quân chiếm gần trọn một ô.
  const fs = Math.min(14, Math.max(9, (size / (n + 1)) * 0.36)) // cỡ chữ toạ độ
  const band = Math.ceil(fs * 1.7)
  const gap = (size - band * (wide ? 2 : 1) - 8) / n
  const m0 = band + gap / 2 + 4 // từ mép bàn tới đường kẻ đầu
  const end = m0 + (n - 1) * gap
  const r = gap * 0.47
  const xy = (i) => [m0 + (i % n) * gap, m0 + Math.floor(i / n) * gap]
  const nameAt = (i) => COLS[i % n] + (n - Math.floor(i / n))

  /** Giao điểm gần chỗ bấm nhất (toạ độ màn hình → toạ độ bàn), ngoài bàn thì null. */
  const pointAt = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    const c = Math.round(((e.clientX - box.left) * (size / box.width) - m0) / gap)
    const row = Math.round(((e.clientY - box.top) * (size / box.height) - m0) / gap)
    return row < 0 || c < 0 || row >= n || c >= n ? null : row * n + c
  }
  const put = (i) => { setAim(null); setHover(null); setWhy(null); onMove({ i }) }
  const tap = (e) => {
    if (!canMove) return
    const i = pointAt(e)
    if (i == null || board[i] != null) return
    const bad = cv.validate(state, mySeat, { i })
    if (bad) { setWhy({ i, ply, key: bad }); setAim(null); return }
    setWhy(null)
    if (e.pointerType !== 'mouse' && aimAt !== i) { setAim({ i, ply }); return }
    put(i)
  }
  const glide = (e) => {
    if (!canMove || e.pointerType !== 'mouse') return
    const i = pointAt(e)
    setHover(i != null && board[i] == null ? i : null)
  }
  const ghost = aimAt ?? (hover != null && cv.validate(state, mySeat, { i: hover }) == null ? hover : null)
  const libs = ghost != null && mySeat != null ? libsAfter(board, n, ghost, mySeat) : []
  const oppPassed = live && last?.pass && last.seat !== mySeat && mySeat != null

  const sum = est.b + est.w + KOMI
  const endState = { ...state, reason: ply >= capOf(n) ? 'cap' : 'pass', winner: state.score ? (state.score[0] > state.score[1] ? 0 : 1) : null }
  const ended = overOf({ state: endState, result, mySeat, names: names || { 0: side(0), 1: side(1) }, reasons: 'games.covay.end.' })

  /** Thẻ người chơi: bố cục rộng là thẻ đứng (quân · tên · Bắt được / Vùng · trạng thái), hẹp là thanh cao BAR. */
  const player = (seat, up) => {
    const on = live && state.turn === seat
    const mine = seat === mySeat
    const status = on && mine ? t('games.yourTurn') : note?.[seat] || (on ? t('games.covay.thinking') : '')
    const ms = clock && clock.seat === seat ? clock.left * 1000 : null
    const low = ms != null && on && ms <= LOW_MS
    const pts = seat ? est.w + KOMI : est.b // vùng (Trắng đã cộng komi)
    const bubble = bubbles?.[seat]
    const timer = ms != null && (
      <span role="timer" style={{
        padding: wide ? '6px 11px' : '5px 9px', borderRadius: 9, font: `700 ${wide ? 19 : 16}px/1 var(--font-mono)`, flexShrink: 0,
        background: !on ? G.inset : low ? G.red : G.teal, color: !on ? G.muted : low ? '#fff' : G.tealInk,
      }}>{mmss(ms)}</span>
    )
    const chip = (d) => (
      <span style={{ position: 'relative', display: 'flex', flexShrink: 0 }}>
        <span aria-hidden="true" style={{ width: d, height: d, borderRadius: '50%', background: WOOD.stone[seat], boxShadow: '1px 2px 4px rgba(0,0,0,.45)' }} />
        {bubble && <Bubble key={bubble.at} msg={bubble} up={up} />}
      </span>
    )
    const name = <span style={{ font: `700 ${wide ? 15 : 14}px/1.2 var(--font-sans)`, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{names?.[seat] || side(seat)}</span>
    const box = {
      position: 'relative', zIndex: bubble ? 25 : undefined, boxSizing: 'border-box', minWidth: 0, borderRadius: 14, color: G.text,
      background: on ? G.tealA(0.09) : G.card, border: '1px solid ' + (on ? G.tealA(0.55) : G.line), transition: 'background .3s, border-color .3s',
    }
    const polite = mine ? 'polite' : undefined
    if (wide) {
      const tile = (label, value) => (
        <div style={{ display: 'grid', gap: 4, padding: '8px 10px', borderRadius: 10, background: G.inset, border: '1px solid ' + G.line, minWidth: 0 }}>
          <span style={{ font: '500 11px/1 var(--font-sans)', color: G.muted, whiteSpace: 'nowrap' }}>{label}</span>
          <span style={{ font: '800 22px/1 var(--font-display)', fontVariantNumeric: 'tabular-nums' }}>{value}</span>
        </div>
      )
      return (
        <div style={{ ...box, display: 'grid', gap: 12, padding: 14 }} aria-live={polite}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            {chip(36)}
            <div style={{ display: 'grid', gap: 3, minWidth: 0 }}>
              {name}
              <span style={{ font: '400 12px/1.2 var(--font-sans)', color: G.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('games.covay.mark' + seat)}</span>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            {tile(t('games.covay.capsLabel'), state.caps[seat])}
            {tile(t('games.covay.areaLabel'), vi(pts))}
          </div>
          {(status || timer) && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minWidth: 0 }}>
              <span style={{ font: '600 12.5px/1.2 var(--font-sans)', color: G.tealHi, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{status}</span>
              {timer}
            </div>
          )}
        </div>
      )
    }
    return (
      <div style={{ ...box, display: 'flex', alignItems: 'center', gap: 10, padding: '0 10px', height: BAR, width: size, flexShrink: 0 }} aria-live={polite}>
        {chip(28)}
        <div style={{ display: 'grid', gap: 3, flex: 1, minWidth: 0 }}>
          {name}
          <span style={{ font: '400 11.5px/1.2 var(--font-mono)', color: G.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {side(seat)} · {t('games.covay.barLine', { caps: state.caps[seat], area: vi(pts) })}
          </span>
        </div>
        {status && <span style={{ font: '600 12px/1.2 var(--font-sans)', color: G.tealHi, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, flexShrink: 1 }}>{status}</span>}
        {timer}
      </div>
    )
  }

  // Hiệu ứng của nước vừa đi (key theo số nước → mỗi nước diễn một lần).
  const fx = []
  const k = 'p' + ply
  if (last && !last.pass) {
    const [x, y] = xy(last.i)
    fx.push(<span key={k + 'land'} style={{ position: 'absolute', left: x, top: y, width: r * 2.8, height: r * 2.8, borderRadius: '50%', border: '3px solid ' + WOOD.ink[last.seat], opacity: 0, animation: 'chRipple .6s ease-out .1s forwards' }} />)
    const caps = last.captured || []
    caps.slice(0, 24).forEach((c, j) => {
      const [cx, cy] = xy(c)
      const dir = last.seat === 0 ? 1 : -1
      fx.push(<span key={k + 's' + c} style={{
        position: 'absolute', left: cx, top: cy, width: 16, height: 16, margin: '-8px 0 0 -8px', borderRadius: '50%', zIndex: 6,
        background: WOOD.stone[1 - last.seat], boxShadow: '0 2px 6px rgba(0,0,0,.45)',
        offsetPath: `path('M0 0 Q${120 * dir} -60 ${260 * dir} -${Math.round(cy + 60)}')`, offsetRotate: '0deg', opacity: 0,
        animation: `cvShot .9s cubic-bezier(.4,0,.7,1) ${0.15 + j * 0.07}s forwards`,
      }} />)
    })
    if (caps.length) {
      for (let j = 0; j < 10; j++) {
        const a = (j / 10) * Math.PI * 2
        const d = 40 + rnd(j * 2.3 + ply) * 30
        const c = ['#ffffff', WOOD.gold, WOOD.board[2]][j % 3]
        fx.push(<span key={k + 'b' + j} style={{ position: 'absolute', left: x, top: y, width: 11, height: 11, background: c, boxShadow: '0 0 6px ' + c, clipPath: 'polygon(50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)', '--dx': Math.cos(a) * d + 'px', '--dy': Math.sin(a) * d + 'px', opacity: 0, animation: 'chBurst .8s cubic-bezier(.2,.7,.3,1) .15s forwards' }} />)
      }
      fx.push(<span key={k + 'txt'} style={{ position: 'absolute', left: x, top: y - 36, padding: '5px 12px', borderRadius: 99, background: PILL[last.seat].bg, color: PILL[last.seat].fg, whiteSpace: 'nowrap', font: '800 18px/1.1 var(--font-display)', boxShadow: '0 8px 20px rgba(0,0,0,.45)', opacity: 0, animation: 'chBanner 1.5s ease-out .15s forwards', zIndex: 8 }}>
        {t('games.covay.fx.take', { n: caps.length })}
      </span>)
    }
  }
  if (last?.pass) {
    fx.push(<span key={k + 'pass'} style={{ position: 'absolute', left: '50%', top: '50%', padding: '6px 14px', borderRadius: 99, background: '#2a2d33', color: '#fff', whiteSpace: 'nowrap', font: '800 20px/1.1 var(--font-display)', boxShadow: '0 8px 20px rgba(0,0,0,.45)', opacity: 0, animation: 'chBanner 1.5s ease-out forwards', zIndex: 8 }}>
      {t('games.covay.fx.pass', { side: side(last.seat) })}
    </span>)
  }
  // Đặt quân (kèm toạ độ đang ngắm) / Bỏ lượt đứng đầu hàng nút của phòng — không thêm một hàng riêng dưới bàn.
  const own = canMove ? [
    ...(aimAt != null ? [{ key: 'put', icon: 'check', label: t('games.covay.putAt', { at: nameAt(aimAt) }), on: () => put(aimAt), main: true, primary: true }] : []),
    { key: 'pass', icon: 'skip-forward', label: t(oppPassed ? 'games.covay.passEnd' : 'games.covay.pass'), on: () => { setAim(null); onMove({ pass: true }) }, main: aimAt == null },
  ] : []
  const buttons = [...own, ...(actions || [])]
  const nCap = last?.captured?.length || 0
  const cut = closeUp && nCap >= 2 && (
    <CutScene key={'cut' + ply} kind="hole" n={nCap} col={WOOD.gold} delay={0.3} {...CUT[last.seat]}
      title={t('games.covay.cut.title' + last.seat, { n: nCap })} sub={t('games.covay.cut.sub')} />
  )
  // Màn kết thúc / Cận cảnh vẽ ở cỡ thiết kế rồi co theo bàn (bàn nhỏ hơn DESIGN thì thu nhỏ, lớn hơn thì giữ nguyên).
  const sc = Math.min(1, size / DESIGN)
  const layer = { position: 'absolute', left: 0, top: 0, width: size / sc, height: size / sc, transform: `scale(${sc})`, transformOrigin: '0 0', pointerEvents: 'none' }

  const boardEl = (
    <div data-game-fx style={{
      position: 'relative', width: size, height: size, flexShrink: 0, borderRadius: 8, overflow: 'hidden', isolation: 'isolate',
      userSelect: 'none', touchAction: 'manipulation', boxShadow: '0 24px 50px -24px rgba(0,0,0,.9), 0 0 0 1px rgba(0,0,0,.35)',
    }}>
      <svg aria-hidden="true" width={size} height={size} style={{ position: 'absolute', inset: 0, display: 'block' }}>
        <defs>
          <linearGradient id={uid + 'w'} x1="0" y1="0" x2="1" y2="1">
            {WOOD.board.map((c, j) => <stop key={j} offset={[0, 0.55, 1][j]} stopColor={c} />)}
          </linearGradient>
          <pattern id={uid + 'g'} width="9" height={size} patternUnits="userSpaceOnUse" patternTransform="rotate(6)">
            <rect width="1.4" height={size} fill={WOOD.grain[0]} />
            <rect x="5" width=".8" height={size} fill={WOOD.grain[1]} />
          </pattern>
        </defs>
        <rect width={size} height={size} fill={`url(#${uid}w)`} />
        <rect width={size} height={size} fill={`url(#${uid}g)`} />
        <g stroke={WOOD.line}>
          {Array.from({ length: n }, (_, j) => {
            const p = m0 + j * gap
            const w = j === 0 || j === n - 1 ? 1.8 : 1
            return [<line key={'v' + j} x1={p} y1={m0} x2={p} y2={end} strokeWidth={w} />, <line key={'h' + j} x1={m0} y1={p} x2={end} y2={p} strokeWidth={w} />]
          })}
        </g>
        {STARS[n].map(([row, c]) => <circle key={row + '-' + c} cx={m0 + c * gap} cy={m0 + row * gap} r={Math.max(2.2, gap * 0.09)} fill={WOOD.line} />)}
        <g fill={WOOD.coord} fontSize={fs} fontWeight={600} textAnchor="middle" style={{ fontFamily: 'var(--font-mono)' }}>
          {Array.from({ length: n }, (_, j) => {
            const p = m0 + j * gap
            return [
              <text key={'t' + j} dominantBaseline="central" x={p} y={band / 2 + 2}>{COLS[j]}</text>,
              <text key={'l' + j} dominantBaseline="central" x={band / 2 + 2} y={p}>{n - j}</text>,
              ...(wide ? [<text key={'b' + j} dominantBaseline="central" x={p} y={size - band / 2 - 2}>{COLS[j]}</text>, <text key={'r' + j} dominantBaseline="central" x={size - band / 2 - 2} y={p}>{n - j}</text>] : []),
            ]
          })}
        </g>
      </svg>

      {/* Hết ván: ô vuông nhỏ đánh dấu đất của từng bên */}
      {over && est.owner.map((who, i) => {
        if (board[i] != null || who == null) return null
        const [x, y] = xy(i)
        const d = gap * 0.36
        return <span key={'a' + i} style={{ position: 'absolute', left: x - d / 2, top: y - d / 2, width: d, height: d, background: WOOD.land[who], boxShadow: '0 0 0 1px rgba(58,40,18,.35)' }} />
      })}

      {board.map((v, i) => {
        if (v == null) return null
        const [x, y] = xy(i)
        return <Stone key={i + '-' + v} seat={v} r={r} x={x} y={y} fresh={last?.i === i} atari={live && atari.has(i)} />
      })}
      {/* Nước vừa đi: vòng tròn màu ngược trên quân */}
      {last?.i != null && board[last.i] != null && (() => {
        const [x, y] = xy(last.i)
        return <span aria-hidden="true" style={{ position: 'absolute', left: x, top: y, width: r * 0.96, height: r * 0.96, borderRadius: '50%', transform: 'translate(-50%, -50%)', boxSizing: 'border-box', border: `${Math.max(1.5, gap * 0.06)}px solid ${WOOD.ink[1 - board[last.i]]}`, pointerEvents: 'none' }} />
      })()}

      {/* Điểm ko: ô vuông viền — nhắc người tới lượt chưa được ăn lại ở đây */}
      {live && ko >= 0 && canMove && (() => {
        const [x, y] = xy(ko)
        const d = gap * 0.5
        return <span aria-hidden="true" style={{ position: 'absolute', left: x - d / 2, top: y - d / 2, width: d, height: d, boxSizing: 'border-box', border: '2.4px solid ' + WOOD.ko, pointerEvents: 'none' }} />
      })()}

      {/* Quân xem trước (rê chuột) / đang ngắm (chạm) + các khí của nó */}
      {ghost != null && mySeat != null && (() => {
        const [x, y] = xy(ghost)
        const dot = Math.min(14, gap * 0.36)
        return (
          <>
            {aimAt != null && (
              <>
                <span style={{ position: 'absolute', left: m0, width: end - m0, top: y - 1, height: 2, background: WOOD.aim, opacity: 0.85, pointerEvents: 'none' }} />
                <span style={{ position: 'absolute', top: m0, height: end - m0, left: x - 1, width: 2, background: WOOD.aim, opacity: 0.85, pointerEvents: 'none' }} />
              </>
            )}
            <Stone seat={mySeat} r={r} x={x} y={y} ghost />
            {libs.map((l) => {
              const [lx, ly] = xy(l)
              return <span key={'l' + l} style={{ position: 'absolute', left: lx, top: ly, width: dot, height: dot, borderRadius: '50%', background: WOOD.aim, boxShadow: '0 0 8px ' + WOOD.aim, transform: 'translate(-50%, -50%)', pointerEvents: 'none', animation: 'chAura 1s ease-in-out infinite' }} />
            })}
          </>
        )
      })()}

      {/* Lớp bấm: một mặt phẳng phủ cả bàn, tự tìm giao điểm gần nhất */}
      <div role="img" aria-label={t('games.covay.boardAria', { n })} onPointerUp={tap} onPointerMove={glide} onPointerLeave={() => setHover(null)}
        style={{ position: 'absolute', inset: 0, zIndex: 5, cursor: canMove ? 'pointer' : 'default' }} />
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 8 }}>{fx}</div>
      <div style={{ ...layer, zIndex: 9 }}>{cut}</div>
      <div style={{ ...layer, zIndex: 20 }}>
        <OverScreen sk={OVER_SK} radius={8 / sc} over={ended} overActions={overActions} />
      </div>
    </div>
  )

  return (
    <div style={{ ...fillCol, gap: 10 }}>
      <div ref={fit} style={fillBox}>
        {wide ? (
          <div style={{ display: 'flex', gap: GAP }}>
            <div style={{ width: SIDE, height: size, display: 'flex', flexDirection: 'column', gap: GAP, flexShrink: 0 }}>
              {player(top, false)}
              {/* Cán cân ước điểm (Trắng đã cộng komi) + dòng tóm luật */}
              <div style={{ flex: 1, display: 'grid', alignContent: 'center', gap: 7, padding: '0 4px', minHeight: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, font: '600 12px/1 var(--font-sans)', color: G.soft, whiteSpace: 'nowrap' }}>
                  <span>{side(0)} {vi(est.b)}</span>
                  <span>{t('games.covay.estimate')}</span>
                  <span>{side(1)} {vi(est.w + KOMI)}</span>
                </div>
                <div aria-hidden="true" style={{ height: 8, borderRadius: 4, overflow: 'hidden', display: 'flex', background: '#EDEAE3' }}>
                  <span style={{ width: (100 * est.b) / sum + '%', background: '#111214', transition: 'width .5s ease' }} />
                </div>
                <span style={{ font: '400 11.5px/1.3 var(--font-sans)', color: G.muted }}>{t('games.covay.ruleLine', { n, komi: komiText })}</span>
              </div>
              {player(bottom, true)}
            </div>
            {boardEl}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: GAP, alignItems: 'center' }}>
            {player(top, false)}
            {boardEl}
            {player(bottom, true)}
          </div>
        )}
      </div>

      {buttons.length > 0 && <ActionRow actions={buttons} style={{ width: '100%', maxWidth: wide ? SIDE + GAP + size : size, margin: '0 auto', flexShrink: 0 }} />}

      {oppPassed && <div style={S.notice} aria-live="polite">{t('games.covay.passed', { side: side(last.seat) })}</div>}

      {canMove && err && <span style={{ ...S.hint, color: 'var(--status-incident-fg)' }} aria-live="polite">{t(err)}</span>}

      {over && state.score && (
        <div style={S.score}>
          {[0, 1].map((p) => (
            <span key={p} style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 99, flexShrink: 0, background: WOOD.stone[p], boxShadow: '0 1px 2px rgba(0,0,0,.4)' }} />
              <span style={{ minWidth: 0 }}>
                {t(p ? 'games.covay.scoreLine1' : 'games.covay.scoreLine0', {
                  side: side(p), stones: stones[p], land: (p ? est.w : est.b) - stones[p], komi: komiText, total: vi(state.score[p]),
                })}
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

const S = {
  hint: { font: 'var(--type-caption)', color: 'var(--text-muted)', textAlign: 'center' },
  notice: {
    justifySelf: 'center', alignSelf: 'center', flexShrink: 0, padding: '6px 12px', borderRadius: 99, textAlign: 'center',
    background: 'var(--status-delayed-bg)', color: 'var(--status-delayed-fg)', font: 'var(--type-caption)',
  },
  score: {
    display: 'grid', gap: 8, gridTemplateColumns: 'minmax(0, 1fr)', padding: '12px 14px', borderRadius: 10, flexShrink: 0,
    background: 'var(--surface-inset)', font: 'var(--type-body)', color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums',
  },
}
