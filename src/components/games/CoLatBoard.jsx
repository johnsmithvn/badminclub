import { useId, useState } from 'react'
import { t } from '#i18n'
import { flipsOf, movesOf } from '#lib/games/colat.js'
import { G } from '#components/games/stage.js'
import { fillBox, fillCol, mmss, useChessClock, useFit } from '#components/games/chessUi.js'

// Bàn Cờ lật kiểu bàn quốc tế chuẩn thi đấu (bản "Cờ lật · Bàn quốc tế", 2026-12-06): khung đen in toạ độ a–h / 1–8, mặt nỉ
// xanh kẻ ô đen, 4 chấm mốc; quân hai mặt (mép dưới lộ màu mặt kia). Bàn là SVG nên phóng to theo ô bàn (không chặn ở
// cỡ thiết kế): ô bàn rộng thì cột người chơi bên trái, hẹp thì thanh trên / dưới — chọn cách nào cho bàn to hơn.
// Ô đặt được hiện chấm; rê chuột (máy tính) hoặc Tab tới ô thì xem trước quân sẽ lật (vòng vàng). Quân mới đặt nở ra
// (gamePop), quân bị kẹp lật lần lượt theo khoảng cách tới quân mới: mặt cũ co lại (gameFlipOut) rồi mặt mới nở ra
// (gameFlip) — effects.css. Đồng hồ tổng (options.clock) như Cờ vua: useChessClock, tự báo hết giờ.
// Bàn đối xứng nên không xoay; người chơi phía dưới / dưới cột luôn là mình. Luật: lib/games/colat.js.
// Màu bàn / quân viết cứng (vật thật — DESIGN.md §2.4), giữ nguyên ở sáng / tối.

const C = 60 // cạnh một ô
const P = 28 // khung in toạ độ
const W = C * 8 + P * 2
const R = 24 // bán kính quân
const MAX = 860 // bàn to nhất (px)
const SIDE = 240 // cột người chơi (bố cục rộng)
const BAR = 54 // thanh người chơi (bố cục hẹp)
const GAP = 12
const LOW_MS = 20000 // đồng hồ dưới ngần này chuyển đỏ (như ChessStage)
const CL = {
  frame: ['#2a2d33', '#121317', '#0b0c0f'],
  felt: ['#23864F', '#1B6F41'],
  line: '#0B2416',
  coord: '#9aa3ad',
  face: [['#55585e', '#16171a', '#050506'], ['#ffffff', '#eeeeee', '#c9c9c9']],
  edge: ['#d6d6d6', '#1b1b1d'], // mép dưới quân = màu mặt kia
  dot: 'rgba(0,0,0,.28)',
  gold: '#F6D58A',
  last: '#E0432F',
}
const FLIP = { transformBox: 'fill-box', transformOrigin: 'center' }
const STARS = [[2, 2], [2, 6], [6, 2], [6, 6]]
const cellName = (i) => 'abcdefgh'[i % 8] + (Math.floor(i / 8) + 1)
const center = (i) => [P + (i % 8) * C + C / 2, P + Math.floor(i / 8) * C + C / 2]
/** Khoảng cách (theo bước vua) giữa hai ô — quân xa quân mới lật sau. */
const dist = (a, b) => Math.max(Math.abs(Math.floor(a / 8) - Math.floor(b / 8)), Math.abs((a % 8) - (b % 8)))

function Disc({ seat, uid, ghost }) {
  return (
    <g opacity={ghost ? 0.55 : 1}>
      {!ghost && <circle cy={5} r={R} fill="rgba(0,0,0,.35)" />}
      {!ghost && <circle cy={2.5} r={R} fill={CL.edge[seat]} />}
      <circle r={R} fill={`url(#${uid}f${seat})`} />
    </g>
  )
}

/** Quân nhỏ trên thẻ người chơi (HTML). */
const Chip = ({ seat, size }) => (
  <span aria-hidden="true" style={{
    width: size, height: size, borderRadius: '50%', flexShrink: 0,
    background: `radial-gradient(circle at 35% 30%, ${CL.face[seat].join(', ')})`, boxShadow: `0 2px 0 ${CL.edge[seat]}, 0 3px 6px rgba(0,0,0,.4)`,
  }} />
)

export default function CoLatBoard({ state, mySeat, canMove, onMove, names }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const [fit, , area] = useFit(W)
  const [hover, setHover] = useState(null)
  const clocks = useChessClock(state, mySeat, onMove)
  const { board, last } = state
  const legal = canMove ? movesOf(board, mySeat) : []
  const preview = hover != null && legal.includes(hover) ? flipsOf(board, hover, mySeat) : []
  const flipped = new Map((last?.flipped || []).map((i) => [i, dist(i, last.cell)]))
  const count = [0, 1].map((p) => board.filter((v) => v === p).length)
  const bottom = mySeat ?? 0
  const put = (i) => { setHover(null); onMove({ cell: i }) }
  const timeUp = state.reason === 'time' ? 1 - state.winner : null // ghế thua vì hết giờ — đồng hồ hiện 0:00

  // Màn chơi không cuộn: thử hai bố cục, lấy cái cho bàn to hơn (chưa đo được chiều cao thì chỉ theo bề ngang).
  const h = area.h || Infinity
  const sideSize = Math.min(MAX, area.w - SIDE - GAP, h)
  const barSize = Math.min(MAX, area.w, h - 2 * (BAR + GAP))
  const wide = sideSize > barSize
  const size = Math.max(200, Math.floor(wide ? sideSize : barSize))

  const nameOf = (seat) => names?.[seat] || t('games.colat.side' + seat)
  const player = (seat) => {
    const on = state.turn === seat && !state.over
    const ms = clocks && (seat === timeUp ? 0 : clocks[seat])
    const low = ms != null && (ms === 0 || (on && ms <= LOW_MS))
    const clock = ms != null && (
      <span role="timer" style={{
        padding: wide ? '6px 10px' : '5px 8px', borderRadius: 9, font: `600 ${wide ? 20 : 16}px/1 var(--font-mono)`, flexShrink: 0,
        ...(low ? { background: G.redA(0.16), color: G.red, border: '1px solid ' + G.redA(0.5) }
          : on ? { background: '#E9EFF7', color: '#0B1633', boxShadow: '0 0 0 3px ' + G.tealA(0.35) }
            : { background: G.inset, color: G.muted, border: '1px solid ' + G.line }),
      }}>{mmss(ms)}</span>
    )
    const who = (
      <div style={{ display: 'grid', gap: 3, flex: 1, minWidth: 0 }}>
        <span style={{ font: `700 ${wide ? 15 : 14}px/1.2 var(--font-sans)`, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameOf(seat)}</span>
        <span style={{ font: '400 12px/1.2 var(--font-sans)', color: on ? G.tealHi : G.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {seat === mySeat ? t('games.bot.you') + ' · ' : ''}{t('games.colat.mark' + seat)}
        </span>
      </div>
    )
    const num = <span style={{ font: `800 ${wide ? 32 : 24}px/1 var(--font-display)`, flexShrink: 0 }}>{count[seat]}</span>
    const box = { borderRadius: 14, background: on ? G.tealA(0.09) : G.card, border: '1px solid ' + (on ? G.tealA(0.55) : G.line), minWidth: 0, boxSizing: 'border-box' }
    return wide ? (
      <div style={{ ...box, display: 'grid', gap: 12, padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}><Chip seat={seat} size={36} />{who}</div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>{num}{clock}</div>
      </div>
    ) : (
      <div style={{ ...box, display: 'flex', alignItems: 'center', gap: 10, padding: '0 10px', height: BAR, width: size, flexShrink: 0 }}>
        <Chip seat={seat} size={28} />{who}{num}{clock}
      </div>
    )
  }

  const svg = (
    <svg
      data-game-fx
      viewBox={`0 0 ${W} ${W}`}
      role="group"
      aria-label={t('games.colat.boardAria')}
      style={{ width: size, height: size, display: 'block', flexShrink: 0, touchAction: 'manipulation', userSelect: 'none' }}
    >
      <defs>
        {CL.face.map(([hi, mid, lo], n) => (
          <radialGradient key={n} id={uid + 'f' + n} cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor={hi} />
            <stop offset="52%" stopColor={mid} />
            <stop offset="100%" stopColor={lo} />
          </radialGradient>
        ))}
        <linearGradient id={uid + 'fr'} x1="0" y1="0" x2="0.6" y2="1">
          {CL.frame.map((c, k) => <stop key={k} offset={[0, 0.6, 1][k]} stopColor={c} />)}
        </linearGradient>
        <radialGradient id={uid + 'felt'} cx="50%" cy="40%" r="75%">
          <stop offset="0%" stopColor={CL.felt[0]} />
          <stop offset="100%" stopColor={CL.felt[1]} />
        </radialGradient>
      </defs>

      <rect width={W} height={W} rx={16} fill={`url(#${uid}fr)`} />
      <rect x={0.5} y={0.5} width={W - 1} height={W - 1} rx={16} fill="none" stroke="rgba(255,255,255,.07)" />
      <g aria-hidden="true" fill={CL.coord} fontSize={14} fontWeight={600} textAnchor="middle" style={{ fontFamily: 'var(--font-mono)' }}>
        {Array.from({ length: 8 }, (_, k) => [
          <text key={'c' + k} x={P + k * C + C / 2} y={P / 2 + 5}>{'abcdefgh'[k]}</text>,
          <text key={'r' + k} x={P / 2} y={P + k * C + C / 2 + 5}>{k + 1}</text>,
        ])}
      </g>
      <rect x={P} y={P} width={C * 8} height={C * 8} fill={`url(#${uid}felt)`} />
      <g stroke={CL.line} strokeWidth={2}>
        {Array.from({ length: 9 }, (_, k) => [
          <line key={'v' + k} x1={P + k * C} y1={P} x2={P + k * C} y2={P + C * 8} />,
          <line key={'h' + k} x1={P} y1={P + k * C} x2={P + C * 8} y2={P + k * C} />,
        ])}
      </g>
      {STARS.map(([r, c]) => <circle key={r + '-' + c} cx={P + c * C} cy={P + r * C} r={5} fill={CL.line} />)}

      {legal.map((i) => {
        if (i === hover) return null
        const [x, y] = center(i)
        return <circle key={'m' + i} cx={x} cy={y} r={7} fill={CL.dot} pointerEvents="none" />
      })}

      {board.map((v, i) => {
        if (v == null) return null
        const [x, y] = center(i)
        const d = flipped.get(i)
        if (d != null) {
          const delay = 120 + (d - 1) * 70
          return (
            <g key={i + '-' + v} transform={`translate(${x} ${y})`}>
              <g style={{ ...FLIP, animation: `gameFlipOut var(--dur-fast) var(--ease-in) ${delay}ms both` }}><Disc seat={1 - v} uid={uid} /></g>
              <g style={{ ...FLIP, animation: `gameFlip var(--dur-fast) var(--ease-out) calc(${delay}ms + var(--dur-fast)) both` }}><Disc seat={v} uid={uid} /></g>
            </g>
          )
        }
        const pop = last && i === last.cell
        return (
          <g key={i + '-' + v} transform={`translate(${x} ${y})`}>
            <g style={pop ? { ...FLIP, animation: 'gamePop var(--dur-base) var(--ease-standard) both' } : undefined}><Disc seat={v} uid={uid} /></g>
          </g>
        )
      })}

      {last && (() => {
        const [x, y] = center(last.cell)
        return <circle cx={x} cy={y} r={4.5} fill={CL.last} pointerEvents="none" style={{ ...FLIP, animation: 'gamePop var(--dur-base) var(--ease-standard) both' }} />
      })()}

      {preview.length > 0 && (
        <g pointerEvents="none">
          {(() => {
            const [x, y] = center(hover)
            return <g transform={`translate(${x} ${y})`}><Disc seat={mySeat} uid={uid} ghost /><circle r={R} fill="none" stroke={CL.gold} strokeWidth={3} /></g>
          })()}
          {preview.map((i) => {
            const [x, y] = center(i)
            return <circle key={'p' + i} cx={x} cy={y} r={8} fill="none" stroke={CL.gold} strokeWidth={3} />
          })}
        </g>
      )}

      {canMove && board.map((_, i) => {
        const ok = legal.includes(i)
        const [x, y] = center(i)
        return (
          <rect key={'hit' + i} x={x - C / 2} y={y - C / 2} width={C} height={C} fill="transparent"
            role={ok ? 'button' : undefined}
            tabIndex={ok ? 0 : undefined}
            aria-label={ok ? t('games.colat.cellAria', { cell: cellName(i), n: flipsOf(board, i, mySeat).length }) : undefined}
            style={{ cursor: ok ? 'pointer' : 'default', outline: 'none' }}
            onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHover(i) }}
            onPointerLeave={() => setHover((v) => (v === i ? null : v))}
            onFocus={() => setHover(i)}
            onBlur={() => setHover((v) => (v === i ? null : v))}
            onKeyDown={(e) => { if (ok && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); put(i) } }}
            onClick={() => { if (ok) put(i) }} />
        )
      })}
    </svg>
  )

  const note = timeUp != null ? t('games.colat.timeUp', { side: t('games.colat.side' + timeUp) })
    : last?.skipped != null && !state.over ? t('games.colat.skipped', { side: t('games.colat.side' + last.skipped) }) : null
  const total = count[0] + count[1]

  return (
    <div style={{ ...fillCol, gap: 10 }}>
      {note && <div style={S.notice} aria-live="polite">{note}</div>}
      <div ref={fit} style={fillBox}>
        {wide ? (
          <div style={{ display: 'flex', gap: GAP, alignItems: 'stretch' }}>
            <div style={{ width: SIDE, display: 'flex', flexDirection: 'column', gap: GAP, flexShrink: 0 }}>
              {player(1 - bottom)}
              <div style={{ flex: 1, display: 'grid', alignContent: 'center', gap: 8, padding: '0 4px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', font: '600 12px/1 var(--font-sans)', color: G.soft }}>
                  <span>{t('games.colat.side0')} {count[0]}</span><span>{t('games.colat.side1')} {count[1]}</span>
                </div>
                <div aria-hidden="true" style={{ height: 8, borderRadius: 4, overflow: 'hidden', display: 'flex', background: CL.face[1][1] }}>
                  <span style={{ width: (100 * count[0]) / total + '%', background: CL.face[0][1], transition: 'width .4s ease' }} />
                </div>
              </div>
              {player(bottom)}
            </div>
            {svg}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: GAP, alignItems: 'center' }}>
            {player(1 - bottom)}
            {svg}
            {player(bottom)}
          </div>
        )}
      </div>
    </div>
  )
}

const S = {
  notice: {
    alignSelf: 'center', flexShrink: 0, padding: '6px 12px', borderRadius: 99, textAlign: 'center',
    background: 'var(--status-delayed-bg)', color: 'var(--status-delayed-fg)', font: 'var(--type-caption)',
  },
}
