import { useEffect, useState } from 'react'
import { Icon } from '#ds'
import { useMobile } from '#hooks/useMobile.js'
import { t } from '#i18n'
import { fillCol } from '#components/games/chessUi.js'
import { colOf, deadlineOf, marksOf, MAX, rowsOf } from '#lib/games/loto.js'

/**
 * Bàn Lô tô kiểu "Gánh hội chợ" (bản thiết kế 2026-12-05): mái bạt sọc + dây đèn, số vừa xướng in trên thẻ gỗ, tờ dò giấy
 * viền đỏ (số đã xướng khoanh bút đỏ, hàng đủ tô xanh, hàng chờ tô vàng), nút Kinh. Nút "k/90" đổi tờ dò ↔ bảng 90 số.
 * Bảng màu LT viết cứng — gánh là một "vật" giữ nguyên ở sáng / tối (DESIGN.md §2.4).
 * Tới nhịp thì máy bất kỳ gửi { call } — server bốc số và chỉ nhận khi đúng là đã tới nhịp (0097). Luật: lib/games/loto.js.
 */
const LT = {
  red: '#C8323A', cream: '#F4E9D2', paper: '#FFF6E2', cell: '#FFFDF6', edge: '#E6C9A0', ink: '#1E3A8A', title: '#8E1F1A', legend: '#5b4a30',
  hatch: 'repeating-linear-gradient(45deg, #F1DDB8 0 4px, #EAD1A4 4px 8px)', fresh: '#FFE3A0',
  full: 'rgba(46,160,90,.26)', fullLine: '#2E9E5B', wait: 'rgba(240,183,92,.38)', waitLine: '#D08A1E',
  wood: 'radial-gradient(circle at 35% 28%, #F6D9A6, #D9A766 45%, #A86F35 100%)', woodSm: 'radial-gradient(circle at 35% 30%, #EBCB98, #C99658 55%, #96612E)',
  num: '#A3201A', numSm: '#8E1F1A',
  booth: 'radial-gradient(60% 50% at 18% 45%, rgba(240,183,92,.17), transparent 70%), linear-gradient(180deg, #1A2238, #111829)',
  boothLine: '#2E3E5C', bamboo: 'repeating-linear-gradient(180deg, #C9A45C 0 86px, #8C6A2E 86px 89px)', wire: '#3A3222',
  text: '#E9EFF7', muted: '#A8B7CB', dim: '#8494AA', gold: '#F0B75C', goldHi: '#FFD98A', track: '#22304A', glass: 'rgba(11,18,36,.6)',
  teal: '#2FCCC3', tealBg: 'rgba(0,178,169,.16)', tealSolid: '#00B2A9', tealInk: '#04302C',
  kinh: 'linear-gradient(180deg, #E8584B, #B3261E 70%)', kinhText: '#FFE7A8',
}
// Dây đèn: 4 nhịp võng (toạ độ 0..1000 × 40, kéo giãn theo bề ngang), mỗi nhịp 4 bóng.
const BULB_COLORS = ['#F0B75C', '#FF9A8F', '#2FCCC3', '#F6E27A', '#8EC8F2']
const BULBS = Array.from({ length: 16 }, (_, i) => {
  const k = [0.125, 0.375, 0.625, 0.875][i % 4]
  return { left: (Math.floor(i / 4) * 25 + 25 * k) + '%', top: 5 + 72 * k * (1 - k), c: BULB_COLORS[i % BULB_COLORS.length] }
})
const side = (seat) => t('games.loto.mark' + seat)

function useNow(on) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return undefined
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [on])
  return now
}

export default function LoToBoard({ state, mySeat, onMove, result, names }) {
  const isMobile = useMobile(768)
  const [showBoard, setShowBoard] = useState(false)
  const { started, over, called } = state
  const live = started && !over && !result
  const seated = mySeat != null && started && !state.out[mySeat]

  // Xướng số: ghế đầu còn chơi gửi trước, ghế sau chờ thêm (phòng máy kia đã tắt); sớm thì server từ chối, thử lại.
  const due = deadlineOf(state)
  const now = useNow(live)
  const [again, setAgain] = useState(0)
  useEffect(() => {
    if (!live || !seated || due == null || called.length >= MAX) return undefined
    const rank = state.out.slice(0, mySeat).filter((o) => !o).length
    const wait = Math.max(0, due - Date.now()) + (rank === 0 ? 200 : 1500 + rank * 700)
    const fire = setTimeout(() => onMove({ call: true }), wait)
    const retry = setTimeout(() => setAgain((k) => k + 1), wait + 4000)
    return () => { clearTimeout(fire); clearTimeout(retry) }
  }, [live, seated, due, called.length, mySeat, state.out, state.ply, again, onMove])

  if (!started) return <div style={S.wait}><span style={S.caption}>{t('games.loto.waiting')}</span></div>

  const got = new Set(called)
  const latest = called.length ? called[called.length - 1] : null
  const mine = mySeat != null ? state.tickets[mySeat] || null : null
  const marks = mine ? marksOf(mine, called) : null
  const secs = live && due != null ? Math.max(0, Math.ceil((due - now) / 1000)) : null
  const pct = secs != null ? Math.min(100, Math.max(0, (100 * (due - now)) / (state.opts.time * 1000))) : 0
  const winner = state.winner
  const nameOf = (seat) => names?.[seat] || side(seat)
  const boardView = !mine || showBoard
  const ball = isMobile ? 64 : 150

  const caller = (
    <section aria-live="polite" aria-label={t('games.loto.called', { k: called.length })}
      style={isMobile ? { display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 } : { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
      <div key={called.length} style={{ ...S.ball, width: ball, height: ball, animation: 'gamePop var(--dur-slow) var(--ease-standard) both' }}>
        <span style={{ font: `800 ${Math.round(ball * 0.52)}px/1 var(--font-display)`, color: LT.num }}>{latest ?? '–'}</span>
      </div>
      <div style={{ display: 'grid', gap: 6, minWidth: 0, flex: isMobile ? 1 : 'none', justifyItems: isMobile ? 'start' : 'center', gridTemplateColumns: 'minmax(0, 1fr)' }}>
        <span style={{ font: `600 ${isMobile ? 12.5 : 13}px/1.2 var(--font-sans)`, color: LT.gold }}>
          {over ? t('games.loto.won', { side: nameOf(winner) }) : called.length ? t('games.loto.called', { k: called.length }) : t('games.loto.first')}
        </span>
        {secs != null && (
          <>
            <span role="timer" style={S.timer}>{t('games.loto.next', { n: secs })}</span>
            <span aria-hidden="true" style={{ ...S.track, width: isMobile ? '100%' : 200 }}><span style={{ ...S.fill, width: pct + '%' }} /></span>
          </>
        )}
        {called.length > 1 && (
          <div aria-label={t('games.loto.prev', { list: called.slice(-6, -1).reverse().join(' · ') })} style={{ display: 'grid', gap: 6, justifyItems: isMobile ? 'start' : 'center' }}>
            {!isMobile && <span style={S.small}>{t('games.loto.prevShort')}</span>}
            <div style={{ display: 'flex', gap: isMobile ? 5 : 8 }}>
              {called.slice(-6, -1).reverse().map((x, i) => (
                <span key={x} aria-hidden="true" style={{ ...S.chipBall, width: isMobile ? 26 : 40, height: isMobile ? 26 : 40, font: `800 ${isMobile ? 12 : 17}px/1 var(--font-display)`, opacity: 1 - i * 0.12 }}>{x}</span>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  )

  const kinh = live && seated && (
    <button type="button" disabled={!marks?.full} onClick={() => onMove({ kinh: true })}
      style={{ ...S.kinh, height: isMobile ? 50 : 60, font: `800 ${isMobile ? 22 : 26}px/1 var(--font-display)`, marginTop: isMobile ? 0 : 14, opacity: marks?.full ? 1 : 0.45, cursor: marks?.full ? 'pointer' : 'not-allowed' }}>
      <Icon name="flag" size={isMobile ? 19 : 22} />{t('games.loto.kinh')}
    </button>
  )

  const seats = (
    <div style={{ flex: 1, minWidth: 0, display: 'flex', gap: 6, flexWrap: isMobile ? 'nowrap' : 'wrap', overflowX: isMobile ? 'auto' : 'visible', scrollbarWidth: 'none' }}>
      {state.tickets.map((tk, seat) => {
        const m = marksOf(tk, called)
        const line = seat === winner ? LT.fullLine : m.waiting ? 'rgba(240,183,92,.45)' : seat === mySeat ? 'rgba(0,178,169,.5)' : LT.boothLine
        return (
          <span key={seat} title={nameOf(seat)} style={{ ...S.seat, borderColor: line, opacity: state.out[seat] ? 0.5 : 1 }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{nameOf(seat)}{seat === mySeat ? ' · ' + t('games.loto.you') : ''}</span>
            {state.out[seat]
              ? <span style={{ color: LT.dim, flexShrink: 0 }}>{' · ' + t('games.loto.out')}</span>
              : m.waiting > 0 && <span style={{ color: LT.gold, fontWeight: 500, flexShrink: 0 }}>{' · ' + t('games.loto.waitingRows', { n: m.waiting })}</span>}
          </span>
        )
      })}
    </div>
  )

  const toggle = mine && (
    <button type="button" aria-pressed={showBoard} aria-label={t('games.loto.board', { k: called.length })} onClick={() => setShowBoard((v) => !v)} style={S.toggle}>
      <Icon name={showBoard ? 'table' : 'layout-grid'} size={14} />
      {showBoard ? t('games.loto.ticketBtn') : <span style={{ fontFamily: 'var(--font-mono)' }}>{t('games.loto.boardBtn', { k: called.length })}</span>}
    </button>
  )

  const ticket = mine && (
    <div style={{ ...S.paper, padding: isMobile ? 12 : 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0, marginBottom: isMobile ? 6 : 10 }}>
        <span style={{ flex: 1, minWidth: 0, font: `800 ${isMobile ? 16 : 19}px/1.1 var(--font-display)`, color: LT.title }}>{t('games.loto.ticketAria')}</span>
        <span style={S.legend}><span aria-hidden="true" style={{ ...S.swatch, background: LT.full, outline: '2px solid ' + LT.fullLine }} />{t('games.loto.legendFull')}</span>
        <span style={S.legend}><span aria-hidden="true" style={{ ...S.swatch, background: LT.wait, outline: '2px dashed ' + LT.waitLine }} />{t('games.loto.legendWait')}</span>
      </div>
      <div role="table" aria-label={t('games.loto.ticketAria')} style={{ flex: '1 1 0', minHeight: 0, display: 'grid', gridTemplateRows: 'repeat(9, minmax(0, 1fr))', gap: isMobile ? 3 : 4 }}>
        {rowsOf(mine).map((row, r) => {
          const miss = marks.miss[r]
          const cells = Array(9).fill(null)
          row.forEach((x) => { cells[colOf(x)] = x })
          return (
            <div key={r} role="row" style={{ display: 'grid', gridTemplateColumns: 'repeat(9, minmax(0, 1fr))', gap: isMobile ? 2 : 3, padding: isMobile ? 2 : 3, borderRadius: 6,
              background: miss === 0 ? LT.full : miss === 1 ? LT.wait : 'transparent',
              outline: miss === 0 ? '2px solid ' + LT.fullLine : miss === 1 ? '2px dashed ' + LT.waitLine : 'none', outlineOffset: -1 }}>
              {cells.map((x, c) => (
                <span key={c} role="cell" style={{ ...S.cell, font: `700 ${isMobile ? 16 : 22}px/1 var(--font-display)`,
                  background: x == null ? LT.hatch : x === latest ? LT.fresh : LT.cell, boxShadow: x == null ? 'none' : 'inset 0 0 0 1px ' + LT.edge }}>
                  {x ?? ''}
                  {x != null && got.has(x) && <span aria-hidden="true" style={{ ...S.ring, borderWidth: isMobile ? 2 : 3 }} />}
                </span>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )

  const board = (
    <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span style={{ ...S.small, flexShrink: 0 }}>{t('games.loto.board', { k: called.length })}</span>
      <div style={{ flex: '1 1 0', minHeight: 0, display: 'grid', gridTemplateColumns: 'repeat(10, minmax(0, 1fr))', gridTemplateRows: 'repeat(9, minmax(0, 1fr))', gap: 3 }}>
        {Array.from({ length: MAX }, (_, i) => i + 1).map((x) => (
          <span key={x} style={{ ...S.num, ...(x === latest ? S.numLast : got.has(x) ? S.numOn : null) }}>{x}</span>
        ))}
      </div>
    </div>
  )

  const awning = isMobile ? { h: 12, s: 7, w: 20 } : { h: 34, s: 16, w: 40 }
  return (
    <div style={fillCol}>
      <div style={S.booth}>
        {!isMobile && <span aria-hidden="true" style={{ ...S.pole, left: 8 }} />}
        {!isMobile && <span aria-hidden="true" style={{ ...S.pole, right: 8 }} />}
        <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: awning.h, background: `repeating-linear-gradient(90deg, ${LT.red} 0 ${awning.w}px, ${LT.cream} ${awning.w}px ${awning.w * 2}px)`, boxShadow: 'inset 0 -6px 10px rgba(0,0,0,.18)' }} />
        <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: awning.h, height: awning.s,
          background: `radial-gradient(circle at ${awning.w / 2}px 0, ${LT.red} 0 ${awning.w / 2 - 1}px, transparent ${awning.w / 2}px) 0 0 / ${awning.w * 2}px ${awning.s}px repeat-x, `
            + `radial-gradient(circle at ${awning.w / 2}px 0, ${LT.cream} 0 ${awning.w / 2 - 1}px, transparent ${awning.w / 2}px) ${awning.w}px 0 / ${awning.w * 2}px ${awning.s}px repeat-x` }} />
        {!isMobile && (
          <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: 48, height: 40 }}>
            <svg width="100%" height="40" viewBox="0 0 1000 40" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0 }}>
              <path d="M0 4 Q125 40 250 4 Q375 40 500 4 Q625 40 750 4 Q875 40 1000 4" fill="none" stroke={LT.wire} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
            </svg>
            {BULBS.map((b, i) => <span key={i} style={{ ...S.bulb, left: b.left, top: b.top + 1, background: b.c, boxShadow: '0 0 12px 3px ' + b.c + '88' }} />)}
          </div>
        )}

        {isMobile
          ? (
            <div style={{ height: '100%', boxSizing: 'border-box', padding: '28px 10px 10px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {caller}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>{seats}{toggle}</div>
              {boardView ? board : ticket}
              {kinh}
            </div>
          )
          : (
            <div style={{ height: '100%', boxSizing: 'border-box', padding: '96px 28px 20px', display: 'grid', gridTemplateColumns: 'minmax(0, 250px) minmax(0, 1fr)', gap: 24 }}>
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: 0 }}>
                {caller}
                {kinh}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, minHeight: 0 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, flexShrink: 0 }}>{seats}{toggle}</div>
                {boardView ? board : ticket}
              </div>
            </div>
          )}
      </div>
    </div>
  )
}

const S = {
  wait: { borderRadius: 12, padding: 14, display: 'grid', placeItems: 'center', background: 'var(--surface-inset)', border: '1px solid var(--border-subtle)' },
  caption: { font: 'var(--type-caption)', color: 'var(--text-muted)', textAlign: 'center' },
  booth: { position: 'relative', flex: '1 1 0', minHeight: 0, borderRadius: 18, overflow: 'hidden', border: '1px solid ' + LT.boothLine, background: LT.booth, color: LT.text, boxShadow: '0 30px 60px -30px rgba(0,0,0,.9)' },
  pole: { position: 'absolute', top: 0, bottom: 0, width: 10, borderRadius: 5, background: LT.bamboo, boxShadow: 'inset -3px 0 0 rgba(0,0,0,.18)' },
  bulb: { position: 'absolute', width: 9, height: 12, marginLeft: -4.5, borderRadius: '50% 50% 45% 45%' },
  ball: { flexShrink: 0, borderRadius: '50%', background: LT.wood, display: 'grid', placeItems: 'center',
    boxShadow: '0 0 0 8px rgba(240,183,92,.08), 0 0 48px 8px rgba(240,183,92,.2), 0 14px 26px -10px rgba(0,0,0,.8), inset 0 0 0 7px rgba(120,70,30,.28), inset 0 0 0 9px #EBC88C' },
  chipBall: { borderRadius: '50%', background: LT.woodSm, color: LT.numSm, display: 'grid', placeItems: 'center', boxShadow: '0 3px 6px rgba(0,0,0,.45), inset 0 0 0 3px rgba(120,70,30,.25)' },
  timer: { font: '500 12.5px/1 var(--font-mono)', color: LT.muted },
  track: { display: 'block', height: 6, borderRadius: 3, background: LT.track, overflow: 'hidden' },
  fill: { display: 'block', height: '100%', borderRadius: 3, background: `linear-gradient(90deg, ${LT.gold}, ${LT.goldHi})`, transition: 'width 1s linear' },
  small: { font: '500 12px/1.2 var(--font-sans)', color: LT.dim },
  kinh: { width: '100%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 14, border: '2px solid ' + LT.goldHi,
    background: LT.kinh, color: LT.kinhText, boxShadow: '0 0 0 4px rgba(255,217,138,.15), 0 12px 26px -8px rgba(224,75,63,.85)', touchAction: 'manipulation' },
  seat: { flexShrink: 0, maxWidth: 220, height: 30, boxSizing: 'border-box', display: 'flex', alignItems: 'center', padding: '0 10px', borderRadius: 15, border: '1px solid',
    background: LT.glass, font: '600 12px/1 var(--font-sans)', whiteSpace: 'nowrap', color: LT.text },
  toggle: { flexShrink: 0, height: 32, display: 'flex', alignItems: 'center', gap: 6, padding: '0 11px', borderRadius: 16, border: '1px solid ' + LT.boothLine,
    background: LT.glass, color: LT.muted, font: '600 12px/1 var(--font-sans)', cursor: 'pointer' },
  paper: { flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', borderRadius: 6, color: LT.ink,
    background: `repeating-linear-gradient(0deg, rgba(160,110,40,.035) 0 1px, transparent 1px 4px), ${LT.paper}`,
    boxShadow: `0 24px 40px -20px rgba(0,0,0,.95), inset 0 0 0 4px ${LT.paper}, inset 0 0 0 6px ${LT.red}, inset 0 0 0 8px ${LT.paper}, inset 0 0 0 9px ${LT.red}` },
  legend: { display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, font: '600 11.5px/1 var(--font-sans)', color: LT.legend },
  swatch: { width: 12, height: 12, borderRadius: 3, outlineOffset: -2 },
  cell: { position: 'relative', minHeight: 0, borderRadius: 4, display: 'grid', placeItems: 'center', color: LT.ink },
  ring: { position: 'absolute', inset: '9% 13%', borderRadius: '50%', borderStyle: 'solid', borderColor: 'rgba(200,50,58,.85)', background: 'rgba(200,50,58,.08)', transform: 'rotate(-8deg)' },
  num: { minHeight: 0, borderRadius: 6, display: 'grid', placeItems: 'center', font: '400 12px/1 var(--font-mono)', color: LT.dim },
  numOn: { background: LT.tealBg, color: LT.teal, fontWeight: 600 },
  numLast: { background: LT.tealSolid, color: LT.tealInk, fontWeight: 800 },
}
