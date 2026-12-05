import { useEffect, useState } from 'react'
import { Avatar, Button } from '#ds'
import { useApp } from '#contexts/AppContext.jsx'
import { useMobile } from '#hooks/useMobile.js'
import { t } from '#i18n'
import dm, { endsFor, TILES } from '#lib/games/domino.js'
import { fillCol } from '#components/games/chessUi.js'

// Bàn Domino kiểu "Bàn gỗ quán nước" (bản thiết kế 2026-12-05): mặt bàn gỗ, đối thủ ngồi quanh bàn (máy tính) hoặc một hàng
// trên bàn (điện thoại / người xem), dây quân giữa bàn có hai mốc đầu dây, nọc góc trái, nước vừa đi góc phải; quân trên tay
// dựng đứng dưới bàn. Bảng màu DM viết cứng — mặt bàn và quân là "vật" giữ nguyên ở sáng / tối (DESIGN.md §2.4); thanh của
// mình và nút dưới bàn vẫn dùng token.
// Quân trên tay KHÔNG có trong state (docs/GAMES.md §5.2): nạp từ game_hands (RLS chỉ trả tay mình; bốc thêm là nạp
// lại), quân còn lại = quân trên tay − quân đã nằm trên dây. Hết ván (server chốt) thì lật quân mọi người.
// Chạm quân sáng để đánh; khớp cả hai đầu thì chọn đầu. Luật: lib/games/domino.js.

const DM = {
  wood: 'repeating-linear-gradient(90deg, rgba(0,0,0,.07) 0 2px, transparent 2px 132px), radial-gradient(60% 55% at 50% 45%, rgba(255,220,170,.16), transparent 70%), linear-gradient(170deg, #8D5D36, #6A4223)',
  rim: 'inset 0 0 0 8px #5a3519, inset 0 0 0 9px rgba(255,255,255,.08), inset 0 10px 30px rgba(0,0,0,.35), 0 24px 48px -24px rgba(0,0,0,.9)',
  ivory: '#F7F2E6', edge: '#b9ad8e', shade: '#a1946f', pip: '#1a1a1a', pipRed: '#C0392B',
  back: '#1F5A48', backEdge: '#3f8a72', backShade: '#174636',
  teal: '#2FCCC3', tealBg: 'rgba(0,178,169,.2)', tealRing: 'rgba(47,204,195,.6)',
  glass: 'rgba(11,18,36,.72)', glassLine: '#2E3E5C', text: '#E9EFF7', muted: '#A8B7CB', gold: '#F0B75C', paper: '#F7F2E6',
}
// Chấm của một nửa quân (0..6), toạ độ trong ô 3 × 3.
const PIPS = { 0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }
const side = (seat) => t('games.domino.mark' + seat)
const same = ([a, b], t2) => TILES[t2][0] === Math.min(a, b) && TILES[t2][1] === Math.max(a, b)
// Chỗ ngồi của đối thủ quanh bàn theo số đối thủ (xếp theo chiều đi sau mình).
const AROUND = { 1: ['top'], 2: ['left', 'right'], 3: ['left', 'top', 'right'] }

function Tile({ a, b, size = 26, vertical, on, ok, dim, onPick, label }) {
  const w = vertical ? size : size * 2
  const h = vertical ? size * 2 : size
  const half = (v, x0, y0) => PIPS[v].map((k) => (
    <circle key={x0 + '-' + y0 + '-' + k} cx={x0 + size * (0.22 + (k % 3) * 0.28)} cy={y0 + size * (0.22 + Math.floor(k / 3) * 0.28)} r={size * 0.085}
      fill={v === 1 || v === 6 ? DM.pipRed : DM.pip} />
  ))
  const shadow = on ? `0 0 0 3px ${DM.teal}, 0 8px 14px rgba(0,0,0,.45)` : ok ? `0 0 0 1.5px ${DM.tealRing}, 0 3px 0 ${DM.shade}` : `0 2px 0 ${DM.shade}, 0 5px 8px rgba(0,0,0,.35)`
  const svg = (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true" style={{ display: 'block' }}>
      <rect x={0.6} y={0.6} width={w - 1.2} height={h - 1.2} rx={size * 0.16} fill={DM.ivory} stroke={DM.edge} strokeWidth={1.2} />
      {vertical
        ? <line x1={size * 0.15} y1={size} x2={size * 0.85} y2={size} stroke={DM.edge} strokeWidth={1.2} />
        : <line x1={size} y1={size * 0.15} x2={size} y2={size * 0.85} stroke={DM.edge} strokeWidth={1.2} />}
      {half(a, 0, 0)}
      {half(b, vertical ? 0 : size, vertical ? size : 0)}
    </svg>
  )
  const box = { flexShrink: 0, borderRadius: size * 0.16, boxShadow: shadow, opacity: dim ? 0.45 : 1 }
  if (!onPick) return <span role="img" style={box} aria-label={label}>{svg}</span>
  return (
    <button type="button" onClick={onPick} aria-label={label} aria-pressed={!!on}
      style={{ ...box, padding: 0, border: 0, background: 'none', cursor: 'pointer', transform: on ? 'translateY(-10px)' : 'none',
        transition: 'transform var(--dur-fast) var(--ease-standard)', touchAction: 'manipulation' }}>
      {svg}
    </button>
  )
}

export default function DominoBoard({ state, mySeat, canMove, onMove, roomId, result, names }) {
  const { a } = useApp()
  const isMobile = useMobile(768)
  const [got, setGot] = useState(null) // { roomId, hands } | { roomId, failed }
  const [tries, setTries] = useState(0)
  const [pick, setPick] = useState({ ply: -1, tile: null })
  const seated = mySeat != null
  const reveal = !!result
  const myCount = seated ? state.counts[mySeat] : 0
  useEffect(() => {
    if (!seated && !reveal) return undefined
    let live = true
    a.gameHand(roomId)
      .then((hands) => { if (live) setGot({ roomId, hands }) })
      .catch((e) => { console.warn('[games] Không nạp được quân:', e?.message || e); if (live) setGot({ roomId, failed: true }) })
    return () => { live = false }
    // Bốc thêm quân → số quân đổi → nạp lại tay.
  }, [a, roomId, seated, reveal, myCount, tries])

  const mine = got?.roomId === roomId ? got : null
  const left = (seat) => (mine?.hands?.[seat] || []).filter((x) => !state.line.some((p) => same(p, x)))
  const hand = seated ? left(mySeat) : []
  const playable = (x) => canMove && dm.validate(state, mySeat, { play: x, end: endsFor(state, x)[0] }) == null
  const any = hand.some(playable)
  const sel = pick.ply === state.ply ? pick.tile : null
  const tap = (x) => {
    const ends = endsFor(state, x)
    if (!playable(x)) return
    if (ends.length > 1 && state.line.length) { setPick({ ply: state.ply, tile: sel === x ? null : x }); return }
    onMove({ play: x, end: ends[0] })
  }
  const last = state.last
  const nameOf = (seat) => names?.[seat] || side(seat)
  const pipsOf = (list) => list.reduce((n, x) => n + TILES[x][0] + TILES[x][1], 0)

  // Đối thủ theo chiều đi sau mình; ngồi quanh bàn khi máy tính + đang ngồi + tối đa 3 đối thủ, còn lại một hàng trên bàn.
  const n = state.counts.length
  const others = seated ? Array.from({ length: n - 1 }, (_, i) => (mySeat + 1 + i) % n) : state.counts.map((_, i) => i)
  const around = !isMobile && seated && AROUND[others.length]
  const at = around ? Object.fromEntries(others.map((s, i) => [around[i], s])) : {}

  const seatChip = (seat, pos) => {
    const turn = !state.over && state.turn === seat
    const vertical = pos === 'left' || pos === 'right'
    return (
      <div key={seat} style={{ ...S.chip, ...(pos ? POS[pos] : null), ...(vertical ? S.chipV : null),
        borderColor: turn ? DM.teal : DM.glassLine, boxShadow: turn ? '0 0 0 3px rgba(47,204,195,.22)' : 'none', opacity: state.out[seat] ? 0.55 : 1 }}>
        <Avatar name={nameOf(seat)} size={vertical ? 34 : 28} />
        <div style={{ display: 'grid', gap: 3, minWidth: 0, justifyItems: vertical ? 'center' : 'start', gridTemplateColumns: 'minmax(0, 1fr)' }}>
          <span title={nameOf(seat)} style={S.chipName}>{nameOf(seat)}{seat === mySeat ? ' · ' + t('games.domino.you') : ''}</span>
          <span style={S.chipMono}>
            {t('games.domino.tilesLeft', { n: state.counts[seat] })}
            {state.out[seat] ? ' · ' + t('games.domino.out') : ''}
            {result?.pips?.[seat] != null ? ' · ' + t('games.domino.pips', { n: result.pips[seat] }) : ''}
          </span>
        </div>
      </div>
    )
  }

  const lastText = last?.play != null ? t('games.domino.lastPlay', { side: nameOf(last.seat), tile: TILES[last.play].join('|') })
    : last?.draw ? t('games.domino.lastDraw', { side: nameOf(last.seat) })
      : last?.pass ? t('games.domino.lastPass', { side: nameOf(last.seat) })
        : last?.out ? t('games.domino.lastOut', { side: nameOf(last.seat) }) : null
  const inset = around
    ? { top: at.top != null ? 78 : 22, left: at.left != null ? 132 : 22, right: at.right != null ? 132 : 22, bottom: 54 }
    : { top: 16, left: 12, right: 12, bottom: 50 }
  const lineSize = isMobile ? 22 : 26
  const handSize = isMobile ? 30 : 38

  return (
    <div style={fillCol}>
      {!around && (
        <div style={{ display: 'grid', gap: 6, gridTemplateColumns: `repeat(${Math.max(1, others.length)}, minmax(0, 1fr))`, flexShrink: 0 }}>
          {others.map((s) => seatChip(s))}
        </div>
      )}

      {/* Mặt bàn ăn hết chỗ còn lại (màn chơi không cuộn); dây dài quá thì cuộn trong mặt bàn. */}
      <div style={S.table}>
        {around && others.map((s, i) => seatChip(s, around[i]))}
        <div aria-live="polite" role={state.line.length ? 'group' : undefined} aria-label={state.line.length ? t('games.domino.ends', { l: state.left, r: state.right }) : undefined}
          style={{ position: 'absolute', ...inset, overflowY: 'auto', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', alignContent: 'safe center', gap: 3, rowGap: 10 }}>
          {state.line.length
            ? (
              <>
                <span aria-hidden="true" style={{ ...S.end, width: lineSize, height: lineSize }}>{state.left}</span>
                {state.line.map(([x, y], k) => <Tile key={x + '-' + y + '-' + k} a={x} b={y} size={lineSize} vertical={x === y} label={x + '–' + y} />)}
                <span aria-hidden="true" style={{ ...S.end, width: lineSize, height: lineSize }}>{state.right}</span>
              </>
            )
            : (
              <span style={S.lead}>{state.lead != null
                ? t('games.domino.firstLead', { side: nameOf(state.turn), tile: TILES[state.lead].join('–') })
                : state.turn != null ? t('games.domino.freeLead', { side: nameOf(state.turn) }) : ''}</span>
            )}
        </div>
        <div style={{ position: 'absolute', left: 18, bottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span aria-hidden="true" style={S.pile} />
          <span style={{ font: '600 12px/1.2 var(--font-sans)', color: DM.paper }}>{t('games.domino.pile')} · <span style={{ fontFamily: 'var(--font-mono)' }}>{state.pile}</span></span>
        </div>
        {lastText && <span style={S.last} title={lastText}>{lastText}</span>}
      </div>

      {seated && !state.over && (
        <div style={S.hand}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span title={nameOf(mySeat)} style={{ flex: 1, minWidth: 0, font: 'var(--type-label)', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {nameOf(mySeat)}
              <span style={{ font: '400 12px/1 var(--font-mono)', color: 'var(--text-muted)' }}>
                {' · ' + t('games.domino.tilesLeft', { n: state.counts[mySeat] })}{mine?.hands ? ' · ' + t('games.domino.pips', { n: pipsOf(hand) }) : ''}
              </span>
            </span>
          </div>
          {mine?.failed
            ? (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
                <span style={S.caption}>{t('games.domino.handFailed')}</span>
                <Button size="sm" variant="secondary" icon="refresh-cw" onClick={() => setTries((k) => k + 1)}>{t('games.tienlen.reloadHand')}</Button>
              </div>
            )
            : (
              <div role="group" aria-label={t('games.domino.handAria', { n: hand.length })}
                style={{ display: 'flex', gap: isMobile ? 8 : 10, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'flex-end', paddingTop: 10 }}>
                {hand.map((x) => (
                  <Tile key={x} a={TILES[x][0]} b={TILES[x][1]} size={handSize} vertical on={sel === x} ok={sel !== x && playable(x)} dim={canMove && !playable(x)}
                    onPick={canMove ? () => tap(x) : undefined} label={TILES[x].join('–')} />
                ))}
              </div>
            )}
          {canMove && sel != null && (
            <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
              <Button icon="arrow-left" onClick={() => onMove({ play: sel, end: 'L' })}>{t('games.domino.toLeft', { n: state.left })}</Button>
              <Button icon="arrow-right" onClick={() => onMove({ play: sel, end: 'R' })}>{t('games.domino.toRight', { n: state.right })}</Button>
            </div>
          )}
          {canMove && !any && state.line.length > 0 && (
            <div style={{ display: 'grid', justifyItems: 'center' }}>
              {state.pile > 0
                ? <Button icon="plus" onClick={() => onMove({ draw: true })}>{t('games.domino.draw')}</Button>
                : <Button variant="secondary" onClick={() => onMove({ pass: true })}>{t('games.domino.pass')}</Button>}
            </div>
          )}
        </div>
      )}

      {state.over && reveal && (
        <div style={S.reveal}>
          {state.counts.map((_, seat) => (
            <div key={seat} style={{ display: 'grid', gap: 6 }}>
              <span style={{ font: 'var(--type-label)', color: 'var(--text-primary)' }}>
                {nameOf(seat)}{result.winners?.includes(seat) ? ' · ' + t('games.domino.winner') : ''}
                {result.scores?.[seat] ? ' · ' + t('games.domino.points', { n: result.scores[seat] }) : ''}
              </span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {left(seat).length ? left(seat).map((x) => <Tile key={x} a={TILES[x][0]} b={TILES[x][1]} size={18} label={TILES[x].join('–')} />) : <span style={S.caption}>{t('games.domino.empty')}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const POS = {
  top: { position: 'absolute', left: '50%', top: 18, transform: 'translateX(-50%)', maxWidth: 260 },
  left: { position: 'absolute', left: 20, top: '50%', transform: 'translateY(-50%)' },
  right: { position: 'absolute', right: 20, top: '50%', transform: 'translateY(-50%)' },
}
const S = {
  table: { position: 'relative', flex: '1 1 0', minHeight: 150, borderRadius: 22, background: DM.wood, boxShadow: DM.rim },
  chip: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, padding: '6px 12px 6px 6px', borderRadius: 14, border: '1px solid', background: DM.glass, color: DM.text, boxSizing: 'border-box' },
  chipV: { flexDirection: 'column', width: 100, padding: '10px 8px', gap: 6, textAlign: 'center' },
  chipName: { font: '700 13px/1.15 var(--font-sans)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' },
  chipMono: { font: '400 11.5px/1 var(--font-mono)', color: DM.muted, whiteSpace: 'nowrap' },
  end: { flexShrink: 0, boxSizing: 'border-box', borderRadius: '50%', border: '2px dashed ' + DM.teal, background: DM.tealBg, color: DM.teal, display: 'grid', placeItems: 'center', font: '800 12px/1 var(--font-display)' },
  lead: { maxWidth: 360, padding: '8px 14px', borderRadius: 12, background: DM.glass, color: DM.text, font: 'var(--type-body)', textAlign: 'center' },
  pile: { width: 16, height: 28, borderRadius: 3, background: DM.back, boxShadow: `inset 0 0 0 1px ${DM.backEdge}, 3px -3px 0 ${DM.backShade}` },
  last: { position: 'absolute', right: 16, bottom: 14, maxWidth: '55%', padding: '5px 10px', borderRadius: 99, background: DM.glass, color: DM.gold,
    font: '600 12px/1.2 var(--font-sans)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  hand: { flexShrink: 0, display: 'grid', gap: 10, gridTemplateColumns: 'minmax(0, 1fr)', padding: '10px 12px 12px', borderRadius: 14,
    background: 'var(--surface-accent-soft)', border: '1px solid var(--border-focus-color)' },
  caption: { font: 'var(--type-caption)', color: 'var(--text-muted)', textAlign: 'center' },
  reveal: { flex: '0 1 auto', minHeight: 0, overflowY: 'auto', display: 'grid', gap: 12, padding: 14, borderRadius: 12, background: 'var(--surface-card)', border: '1px solid var(--border-subtle)' },
}
