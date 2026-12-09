import { useState } from 'react'
import { Icon } from '#ds'
import { G, btn, card, mono } from '#components/games/stage.js'
import { SKINS, setSkin, useSkin } from '#components/games/chessSkins.js'
import { fillBox, fillCol, mmss, rnd, useFit } from '#components/games/chessUi.js'
import { STICKERS, stickerOf } from '#components/games/characters.js'
import { useMobile } from '#hooks/useMobile.js'
import { t } from '#i18n'

// Sân khấu chung của bàn Cờ vua / Cờ tướng (bản thiết kế "Co Vua" / "Co Tuong"):
//   thanh đối thủ (ô ký hiệu, tên, quân đã ăn + điểm hơn, trạng thái, đồng hồ)
//   cột cán cân lực lượng + khung bàn viền vàng đính ngọc ở bốn góc (bàn vẽ ở cỡ thiết kế rồi co cho vừa màn hình)
//   thanh của mình · lời xin hoà · lưới nút (Đi lại / Gợi ý / Xin hoà / Xin thua — phòng truyền `actions`).
// Bàn và hiệu ứng mang màu skin (viết cứng — chessSkins.js); thanh người chơi và nút đi theo token của app.
// CoVuaBoard / CoTuongBoard vẽ ô + quân làm `children`; lớp hiệu ứng dùng chung là <ChessFx>.

const LOW_MS = 20000 // dưới ngần này đồng hồ chuyển đỏ

/**
 * Bong bóng chat nổi cạnh ô ký hiệu (bản "Cờ · sinh động"): tin chữ hoặc sticker vừa gửi, `up` = mở lên trên (thanh dưới).
 * Màu viết cứng như bản thiết kế (bong bóng sáng chữ tối) — đọc được trên cả nền sáng lẫn tối.
 */
export function Bubble({ msg, up }) {
  const stk = stickerOf(msg.text)
  const tail = { position: 'absolute', left: 14, width: 0, height: 0, borderLeft: '7px solid transparent', borderRight: '7px solid transparent', ...(up ? { bottom: -7, borderTop: '8px solid #F4F7FB' } : { top: -7, borderBottom: '8px solid #F4F7FB' }) }
  return (
    <span role="status" style={{
      position: 'absolute', left: 2, ...(up ? { bottom: 'calc(100% + 8px)' } : { top: 'calc(100% + 8px)' }), zIndex: 30, width: 'max-content', maxWidth: 220,
      padding: stk ? 6 : '7px 11px', borderRadius: 14, background: '#F4F7FB', color: '#0B1220', font: '600 13.5px/1.35 var(--font-sans)',
      overflowWrap: 'anywhere', boxShadow: '0 10px 26px rgba(0,0,0,.45)', transformOrigin: up ? '16px 100%' : '16px 0', animation: 'gbPop .4s cubic-bezier(.2,1.5,.4,1)',
    }}>
      {stk ? <img src={STICKERS[stk].src} alt={t('games.room.stk.' + stk)} style={{ display: 'block', width: 52, height: 52 }} /> : msg.text}
      <span style={tail} />
    </span>
  )
}

function Bar({ p, active, up }) {
  const low = p.clock != null && active && p.clock <= LOW_MS
  return (
    <div style={{
      ...card, borderRadius: 16, display: 'flex', alignItems: 'center', gap: 12, padding: '9px 14px', position: 'relative', zIndex: p.bubble ? 25 : undefined,
      background: active ? G.tealA(0.08) : G.card, borderColor: active ? G.tealA(0.5) : G.line, boxShadow: active && p.glow ? `0 0 30px -10px ${p.glow}` : undefined,
      transition: 'background .3s, border-color .3s',
    }} aria-live={p.me ? 'polite' : undefined}>
      <span style={{ position: 'relative', display: 'flex', flexShrink: 0 }}>
        {p.mark}
        {p.bubble && <Bubble key={p.bubble.at} msg={p.bubble} up={up} />}
      </span>
      <div style={{ display: 'grid', gap: 3, flex: 1, minWidth: 0, gridTemplateColumns: 'minmax(0, 1fr)' }}>
        <span style={{ font: '700 15px/1.2 var(--font-sans)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {p.name}{p.tag && <span style={{ fontWeight: 400, color: G.muted, fontSize: 12 }}> {p.tag}</span>}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 2, minHeight: 20, flexWrap: 'wrap' }}>
          {p.caps}
          {p.adv > 0 && <span style={{ ...mono, marginLeft: 6 }}>+{p.adv}</span>}
        </div>
      </div>
      {p.status && <span style={{ font: '600 12.5px/1.2 var(--font-sans)', color: p.alert ? G.red : G.tealHi, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, flexShrink: 1 }}>{p.status}</span>}
      {p.clock != null && (
        <span role="timer" style={{
          padding: '6px 13px', borderRadius: 9, font: '700 21px/1 var(--font-mono)', flexShrink: 0,
          background: !active ? G.inset : low ? G.red : G.teal, color: !active ? G.muted : low ? '#fff' : G.tealInk,
        }}>{mmss(p.clock)}</span>
      )}
    </div>
  )
}

/**
 * `sk` skin (`gem: false` = khung không đính ngọc góc) · `box` { w, h, pad, radius } cỡ thiết kế của mặt bàn và lề khung ·
 * `top` / `bottom` thanh người chơi { mark (ô ký hiệu), name, tag, caps, adv, status, alert, clock (ms | null), me,
 * bubble (tin chat vừa gửi { text, at } — useBubbles), glow (màu quầng khi tới lượt) } · `turnTop` / `turnBottom` ai đang tới lượt ·
 * `evalPct` 0–100 phần của người ngồi dưới · `over` { title, sub } | null · `overActions` / `actions`
 * [{ key, icon, label, on, off, danger, soft }] · `offer` { text, answer? (đồng ý: boolean) → void } ·
 * `overDelay` giây chờ trước khi màn kết thúc hiện (để lồng chiếu bí diễn xong).
 */
export default function ChessStage({ sk, box, top, bottom, turnTop, turnBottom, evalPct, over, overActions, actions, offer, overDelay, children }) {
  const DW = box.w + box.pad * 2 + 4 + (evalPct == null ? 0 : 26)
  const DH = box.h + box.pad * 2 + 4
  // Bàn co theo chiều chật hơn của ô bàn (màn chơi không cuộn); thanh người chơi / nút bám đúng bề ngang bàn.
  const [ref, k] = useFit(DW, DH)
  const lane = { width: '100%', maxWidth: DW * k, margin: '0 auto', flexShrink: 0 }
  const gem = (pos) => <span aria-hidden="true" style={{ position: 'absolute', ...pos, width: 16, height: 16, transform: 'rotate(45deg)', background: sk.acc, boxShadow: '0 0 12px ' + sk.acc }} />

  return (
    <div style={fillCol}>
      <div style={lane}><Bar p={top} active={turnTop} /></div>
      <div ref={ref} style={fillBox}>
      <div style={{ width: DW * k, height: DH * k, position: 'relative', background: `radial-gradient(closest-side, ${sk.page}, transparent)` }}>
        <div data-game-fx style={{ width: DW, height: DH, transform: `scale(${k})`, transformOrigin: '0 0', display: 'flex', alignItems: 'stretch', gap: 14 }}>
          {evalPct != null && (
            <div title={t('games.chess.balance')} style={{ width: 12, borderRadius: 6, background: 'rgba(0,0,0,.45)', border: '1px solid rgba(148,163,184,.25)', position: 'relative', overflow: 'hidden', flexShrink: 0 }}>
              <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: evalPct + '%', background: `linear-gradient(0deg, ${sk.acc}, rgba(255,255,255,.85))`, boxShadow: '0 0 12px ' + sk.acc, transition: 'height .6s cubic-bezier(.3,.7,.2,1)' }} />
            </div>
          )}
          <div style={{
            position: 'relative', padding: box.pad, borderRadius: 22, background: sk.frame, border: '2px solid ' + sk.border,
            boxShadow: `0 30px 70px -30px rgba(0,0,0,.8), 0 0 50px -12px rgba(${sk.rgb},.35), inset 0 0 0 6px rgba(0,0,0,.25)`,
          }}>
            {sk.gem !== false && <>{gem({ left: -9, top: -9 })}{gem({ right: -9, top: -9 })}{gem({ left: -9, bottom: -9 })}{gem({ right: -9, bottom: -9 })}</>}
            <div style={{ position: 'relative', width: box.w, height: box.h, userSelect: 'none', touchAction: 'manipulation' }}>
              {/* Gói bàn vào một lớp riêng (isolation): zIndex của quân trong bàn (Cờ gánh tới 55) không vượt được màn kết thúc. */}
              <div style={{ position: 'absolute', inset: 0, isolation: 'isolate' }}>{children}</div>
              <OverScreen sk={sk} radius={box.radius} over={over} overActions={overActions} overDelay={overDelay} />
            </div>
          </div>
        </div>
      </div>
      </div>
      <div style={lane}><Bar p={bottom} active={turnBottom} up /></div>

      {offer && (
        <div style={{ ...card, ...lane, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', flexWrap: 'wrap', borderColor: G.goldA(0.45), background: G.goldA(0.08) }} role="status">
          <Icon name="handshake" size={16} />
          <span style={{ font: '600 13px/1.3 var(--font-sans)', flex: 1, minWidth: 0 }}>{offer.text}</span>
          {offer.answer && (
            <>
              <button type="button" onClick={() => offer.answer(true)} style={btn('primary', { sm: true })}>{t('games.chess.accept')}</button>
              <button type="button" onClick={() => offer.answer(false)} style={btn('ghost', { sm: true })}>{t('games.chess.decline')}</button>
            </>
          )}
        </div>
      )}

      {actions?.length > 0 && <ActionRow actions={actions} style={lane} />}
    </div>
  )
}

/**
 * Màn kết thúc che bàn (đặt trong khung bàn có position: relative, cỡ thiết kế): `over` { title, sub } | null ·
 * `overActions` [{ key, label, on }] (nút đầu tô màu `sk.acc`) · `radius` bo góc · `overDelay` giây chờ trước khi hiện.
 * Có nút Xem bàn để gấp lại xem thế cờ cuối; ván mới (over đổi) thì hiện lại. Luôn render (trả null) để giữ trạng thái gấp.
 */
export function OverScreen({ sk, radius, over, overActions, overDelay }) {
  const [peek, setPeek] = useState(null)
  if (!over || peek === over.title + over.sub) return null
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 20, borderRadius: radius, background: 'rgba(5,6,16,.74)', backdropFilter: 'blur(3px)', animation: overDelay ? `chOverIn .4s ease-out ${overDelay}s both` : undefined, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center', pointerEvents: 'auto' }}>
      <div style={{ font: 'italic 700 50px/1.1 var(--font-display)', color: sk.acc, textShadow: '0 0 30px ' + sk.acc }}>{over.title}</div>
      {over.sub && <div style={{ font: '400 17px/1.4 var(--font-sans)', color: '#e6edf7', maxWidth: 420 }}>{over.sub}</div>}
      <div style={{ display: 'flex', gap: 10, marginTop: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        {(overActions || []).map((x, i) => (
          <button key={x.key} type="button" onClick={x.on} style={{
            padding: '12px 22px', borderRadius: 12, font: `${i ? 600 : 800} 16px/1 var(--font-sans)`, cursor: 'pointer',
            ...(i ? { background: 'transparent', color: '#fff', border: '1px solid rgba(255,255,255,.3)' } : { background: sk.acc, color: '#1a1200', border: '1px solid ' + sk.acc }),
          }}>{x.label}</button>
        ))}
        <button type="button" onClick={() => setPeek(over.title + over.sub)} style={{ padding: '12px 18px', borderRadius: 12, font: '600 16px/1 var(--font-sans)', cursor: 'pointer', background: 'transparent', color: '#cbd5e1', border: '1px solid rgba(255,255,255,.2)' }}>{t('games.chess.viewBoard')}</button>
      </div>
    </div>
  )
}

/**
 * Hàng nút dưới bàn: [{ key, icon, label, on, off, danger, soft, primary, main, more }].
 * Điện thoại: nút `more` gom vào menu ⋯ (hàng chỉ một dòng ngắn, bàn được thêm chỗ); chỉ nút `main` có chữ và rộng gấp đôi.
 * Máy tính: đủ nút, đủ chữ. `look(x)` = kiểu nút riêng của bàn (Ô ăn quan: nút vàng trên sơn mài), mặc định nút app.
 */
const cell = { padding: '11px 8px', font: '600 13px/1 var(--font-sans)', minWidth: 0 }
const appLook = (x) => ({ ...btn(x.primary ? 'primary' : x.danger ? 'danger' : x.soft ? 'soft' : 'ghost'), ...cell })
export function ActionRow({ actions, style, look = appLook }) {
  const isMobile = useMobile(768)
  const [open, setOpen] = useState(false)
  const inline = isMobile ? actions.filter((x) => !x.more) : actions
  const extra = isMobile ? actions.filter((x) => x.more) : []
  return (
    <div style={{ ...style, display: 'flex', gap: 8 }}>
      {inline.map((x) => (
        <button key={x.key} type="button" disabled={x.off} onClick={x.on} title={x.label} aria-label={x.label}
          style={{ ...look(x), justifyContent: 'center', minWidth: 0, flex: x.main ? 2 : 1, opacity: x.off ? 0.45 : 1, cursor: x.off ? 'default' : 'pointer' }}>
          <Icon name={x.icon} size={15} />
          {(!isMobile || x.main) && <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.label}</span>}
        </button>
      ))}
      {extra.length > 0 && (
        <div style={{ position: 'relative', flex: 1, display: 'flex', minWidth: 0 }}>
          <button type="button" aria-label={t('common.more')} aria-expanded={open} onClick={() => setOpen(!open)} style={{ ...look({}), justifyContent: 'center', minWidth: 0, flex: 1 }}>
            <Icon name="ellipsis" size={15} />
          </button>
          {open && (
            <>
              <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 40 }} />
              <div role="menu" style={{ position: 'absolute', right: 0, bottom: 'calc(100% + 8px)', zIndex: 41, minWidth: 190, padding: 6, display: 'grid', gap: 2, borderRadius: 12, background: 'var(--surface-overlay)', border: '1px solid ' + G.lineHi, boxShadow: 'var(--shadow-lg)' }}>
                {extra.map((x) => (
                  <button key={x.key} type="button" role="menuitem" disabled={x.off} onClick={() => { setOpen(false); x.on() }}
                    style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px', borderRadius: 8, border: 0, background: 'transparent', color: x.danger ? G.red : G.text, font: '600 14px/1 var(--font-sans)', textAlign: 'left', opacity: x.off ? 0.45 : 1, cursor: x.off ? 'default' : 'pointer' }}>
                    <Icon name={x.icon} size={16} />{x.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Lớp hiệu ứng phủ trên mặt bàn (không bắt chuột). Mọi thứ suy từ thế cờ hiện tại, gắn key theo `ply` nên mỗi nước
 * mới tự diễn lại: vệt nước đi · gợn sóng ô đến · chớp + mảnh bung + hồn quân khi ăn · cột sáng phong cấp · chữ CHIẾU!
 * Luôn có: bụi sáng bay, hào quang quân bị chiếu, vòng chọn quay, mũi tên gợi ý.
 *   `at(i)` tâm ô / điểm i (px thiết kế) · `cell` cạnh ô · `last` { from, to } · `cap` { colors, node } quân vừa bị ăn ·
 *   `promo` vừa phong cấp · `check` ô vua bị chiếu · `banner` { text, mate } · `sel` ô đang chọn · `hint` { from, to } ·
 *   `pills` [{ i, text, bg, fg, dy, delay, splash }] nhãn nổi trên ô i (Nhập thành · Thăng cấp · Tốt qua sông …), mỗi nước một
 *   lần; `splash` [màu…] thêm vòng sóng + giọt nước bắn ở chân nhãn (quân lội qua sông).
 */
export function ChessFx({ sk, w, h, at, cell, ply, last, cap, promo, check, banner, sel, hint, pills, motes = true }) {
  const kids = []
  const ink = sk.blend === 'multiply' // skin Mực tàu: hiệu ứng mực, không phát sáng
  if (motes) {
    for (let j = 0; j < 16; j++) {
      const sz = 2 + rnd(j * 3) * 3
      kids.push(<span key={'m' + j} style={{ position: 'absolute', left: rnd(j) * w, top: h * 0.3 + rnd(j * 5) * h * 0.68, width: sz, height: sz, borderRadius: '50%', background: sk.acc, boxShadow: '0 0 8px ' + sk.acc, opacity: 0, animation: `chMote ${7 + rnd(j * 7) * 6}s linear ${rnd(j * 11) * 7}s infinite` }} />)
    }
  }
  if (check != null) {
    const c = at(check)
    kids.push(<div key={'aura' + check} style={{ position: 'absolute', left: c.x, top: c.y, width: cell * 1.5, height: cell * 1.5, borderRadius: '50%', background: 'radial-gradient(circle, rgba(255,70,90,.8), rgba(255,0,60,.3) 50%, transparent 70%)', animation: 'chAura 1.1s ease-in-out infinite' }} />)
  }
  if (sel != null) {
    const c = at(sel)
    kids.push(<div key="sel" style={{ position: 'absolute', left: c.x, top: c.y, width: cell * 0.95, height: cell * 0.95, borderRadius: '50%', border: '2px dashed ' + sk.acc, boxShadow: `0 0 18px rgba(${sk.rgb},.7), inset 0 0 14px rgba(${sk.rgb},.5)`, animation: 'chSpin 6s linear infinite' }} />)
  }
  if (hint) {
    const a = at(hint.from)
    const b = at(hint.to)
    const ang = Math.atan2(b.y - a.y, b.x - a.x)
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    kids.push(<div key="hint" style={{ position: 'absolute', left: a.x, top: a.y - 4, width: Math.max(0, len - 14), height: 8, borderRadius: 4, background: `linear-gradient(90deg, rgba(${sk.rgb},.15), rgba(${sk.rgb},.95))`, boxShadow: `0 0 14px rgba(${sk.rgb},.8)`, transformOrigin: '0 50%', transform: `rotate(${ang}rad)`, animation: 'chHint 1.2s ease-in-out infinite', zIndex: 3 }} />)
    kids.push(
      <div key="hintHead" style={{ position: 'absolute', left: b.x - 13, top: b.y - 13, width: 26, height: 26, transform: `rotate(${ang}rad)`, zIndex: 3 }}>
        <div style={{ width: 0, height: 0, borderTop: '13px solid transparent', borderBottom: '13px solid transparent', borderLeft: '22px solid ' + sk.acc, filter: `drop-shadow(0 0 8px ${sk.acc})`, animation: 'chHint 1.2s ease-in-out infinite' }} />
      </div>,
    )
  }
  if (last) {
    const a = at(last.from)
    const b = at(last.to)
    const k = 'p' + ply
    kids.push(<div key={k + 'st'} style={{ position: 'absolute', left: a.x, top: a.y - 3, width: Math.hypot(b.x - a.x, b.y - a.y), height: 6, borderRadius: 3, background: `linear-gradient(90deg, rgba(${sk.rgb},0), rgba(${sk.rgb},.9))`, boxShadow: `0 0 16px rgba(${sk.rgb},.8)`, transformOrigin: '0 50%', transform: `rotate(${Math.atan2(b.y - a.y, b.x - a.x)}rad)`, animation: 'chStreak .6s ease-out forwards', zIndex: 4 }} />)
    kids.push(<div key={k + 'land'} style={{ position: 'absolute', left: b.x, top: b.y, width: cell * 1.14, height: cell * 1.14, borderRadius: '50%', border: '2px solid ' + sk.acc, boxShadow: `0 0 16px rgba(${sk.rgb},.7)`, opacity: 0, animation: 'chRipple .75s ease-out .32s forwards', zIndex: 5 }} />)
    if (promo) kids.push(<div key={k + 'beam'} style={{ position: 'absolute', left: b.x - cell / 2 + 6, top: b.y - cell / 2 - 260, width: cell - 12, height: cell + 260, background: `linear-gradient(0deg, rgba(${sk.rgb},.9), rgba(${sk.rgb},0))`, transformOrigin: '50% 100%', filter: 'blur(2px)', opacity: 0, animation: 'chBeam 1.4s ease-out .3s forwards', zIndex: 7, mixBlendMode: 'screen' }} />)
    if (cap) {
      const cols = cap.colors
      kids.push(<div key={k + 'flash'} style={{ position: 'absolute', left: b.x, top: b.y, width: 150, height: 150, borderRadius: '50%', background: ink ? `radial-gradient(circle, ${cols[0]}, rgba(0,0,0,.25) 35%, transparent 65%)` : `radial-gradient(circle, #fff, ${cols[0]} 25%, transparent 65%)`, opacity: 0, animation: 'chFlash .55s ease-out .28s forwards', zIndex: 7, mixBlendMode: ink ? 'multiply' : 'screen' }} />)
      for (let j = 0; j < 22; j++) {
        const ang = (j / 22) * Math.PI * 2 + rnd(j * 3.3) * 0.5
        const dist = 48 + rnd(j * 7.1) * 80
        const sz = 4 + rnd(j * 2.2) * 6
        const col = cols[j % 3]
        kids.push(<span key={k + 'b' + j} style={{
          position: 'absolute', left: b.x, top: b.y, width: sz, height: ink ? sz : sz * 1.6, borderRadius: ink ? '50%' : 0, background: col,
          clipPath: ink ? 'none' : 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)', boxShadow: ink ? 'none' : '0 0 8px ' + col,
          '--dx': Math.cos(ang) * dist + 'px', '--dy': Math.sin(ang) * dist + 'px', opacity: 0,
          animation: `chBurst ${0.9 + rnd(j) * 0.5}s cubic-bezier(.15,.7,.3,1) .28s forwards`, zIndex: 7,
        }} />)
      }
      kids.push(<div key={k + 'soul'} style={{ position: 'absolute', left: b.x - cell / 2, top: b.y - cell / 2, width: cell, height: cell, display: 'grid', placeItems: 'center', opacity: 0, animation: 'chSoul 1.4s ease-out .26s forwards', zIndex: 7, filter: `drop-shadow(0 0 12px ${cols[0]})` }}>{cap.node}</div>)
    }
    pills?.forEach((q, j) => {
      const c = at(q.i)
      kids.push(<span key={k + 'pill' + j} style={{
        position: 'absolute', left: c.x, top: c.y + (q.dy ?? -cell * 0.6), zIndex: 9, padding: '5px 12px', borderRadius: 99, background: q.bg, color: q.fg || '#fff', whiteSpace: 'nowrap',
        font: '800 20px/1.1 var(--font-display)', letterSpacing: '.02em', boxShadow: '0 8px 18px rgba(0,0,0,.45)', opacity: 0, animation: `chBanner 1.6s ease-out ${q.delay ?? 0.4}s forwards`,
      }}>{q.text}</span>)
      if (q.splash) {
        const y = c.y + (q.dy ?? 0) + 14
        const d = q.delay ?? 0.4
        kids.push(<span key={k + 'sp' + j} style={{ position: 'absolute', left: c.x, top: y, width: cell * 1.3, height: cell * 0.5, borderRadius: '50%', border: '3px solid ' + q.splash[0], boxShadow: '0 0 14px ' + q.splash[0], opacity: 0, animation: `chRipple .8s ease-out ${d}s forwards`, zIndex: 8 }} />)
        for (let n = 0; n < 12; n++) {
          const ang = Math.PI + (n / 11) * Math.PI // nửa trên: giọt bắn lên
          const col = q.splash[n % q.splash.length]
          kids.push(<span key={k + 'dr' + j + '-' + n} style={{ position: 'absolute', left: c.x, top: y, width: 7, height: 9, borderRadius: '50% 50% 50% 50% / 60% 60% 40% 40%', background: col, '--dx': Math.cos(ang) * (34 + rnd(n) * 30) + 'px', '--dy': Math.sin(ang) * (30 + rnd(n * 3) * 34) + 'px', opacity: 0, animation: `chBurst .8s cubic-bezier(.2,.7,.3,1) ${d}s forwards`, zIndex: 8 }} />)
        }
      }
    })
    if (banner) {
      kids.push(<div key={k + 'banner'} style={{
        position: 'absolute', left: '50%', top: '50%', zIndex: 8, font: `italic 700 ${banner.mate ? 76 : 66}px/1 var(--font-display)`, letterSpacing: '.04em', whiteSpace: 'nowrap',
        color: banner.mate ? sk.acc : '#ff6b81', textShadow: `0 0 30px ${banner.mate ? sk.acc : 'rgba(255,60,90,.9)'}, 0 4px 0 rgba(0,0,0,.5)`, opacity: 0, animation: 'chBanner 1.5s ease-out .35s forwards',
      }}>{banner.text}</div>)
    }
  }
  return <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 2 }}>{kids}</div>
}

/** Hàng chọn skin bàn (đầu trang phòng cờ) — nhớ theo máy. `kind` = 'covua' | 'cotuong'. */
export function SkinPicker({ kind }) {
  const [cur] = useSkin(kind)
  const isMobile = useMobile(768)
  return (
    <div role="group" aria-label={t('games.skin.label')} style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 12, background: G.card, border: '1px solid ' + G.line, flexShrink: 0 }}>
      {Object.entries(SKINS[kind]).map(([id, v]) => (
        <button key={id} type="button" aria-pressed={cur === id} title={t('games.skin.' + id)} aria-label={t('games.skin.' + id)} onClick={() => setSkin(kind, id)}
          style={{
            display: 'flex', alignItems: 'center', gap: 7, padding: isMobile ? 7 : '6px 11px', borderRadius: 9, border: 0, cursor: 'pointer', whiteSpace: 'nowrap', font: '600 13px/1 var(--font-sans)',
            background: cur === id ? G.tealA(0.16) : 'transparent', color: cur === id ? G.tealHi : G.soft,
          }}>
          <span style={{ width: 12, height: 12, borderRadius: 3, background: v.sw, boxShadow: '0 0 0 1px ' + G.lineHi }} />
          {!isMobile && t('games.skin.' + id)}
        </button>
      ))}
    </div>
  )
}
