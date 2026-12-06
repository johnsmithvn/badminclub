import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '#ds'
import { G, btn } from '#components/games/stage.js'
import { t } from '#i18n'

// Game có bố cục xoay ngang (bàn nhận prop `land`, vẽ đủ màn 844 × 390): điện thoại hiện nút "Xoay ngang" — cả phòng
// online (GameRoom) lẫn chơi với máy (BotRoom).
export const LAND_GAMES = ['bacay', 'phom', 'tienlen', 'xidach']
// Game có thêm bố cục ngang hẹp (`land="side"`): mở tấm Phòng chơi thì đẩy bàn sang trái; game khác tấm vẫn phủ lên.
export const SIDE_GAMES = ['tienlen']

/** Màn đang dọc — khung ngang phải tự xoay 90° (người chơi nghiêng máy) khi trình duyệt chưa xoay theo. */
function usePortrait() {
  const q = '(orientation: portrait)'
  const [on, setOn] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches)
  useEffect(() => {
    const mq = window.matchMedia?.(q)
    if (!mq) return undefined
    const fn = (e) => setOn(e.matches)
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [])
  return on
}

/** Nút "⟲ Xoay ngang" trên đầu trang phòng chơi. */
export function LandButton({ onClick }) {
  return (
    <button type="button" onClick={onClick} style={{
      display: 'flex', alignItems: 'center', gap: 5, height: 36, padding: '0 10px', borderRadius: 10, cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap',
      border: '1px solid rgba(240,183,92,.5)', background: 'rgba(224,138,0,.14)', color: '#F0B75C', font: '800 12px/1 var(--font-sans)',
    }}>⟲ {t('games.landOn')}</button>
  )
}

/**
 * Khung xoay ngang (bản "điện thoại xoay ngang"): phủ kín màn, máy còn dọc thì xoay 90° để người chơi nghiêng máy.
 * Bàn (children) tự vẽ đủ 844 × 390 (prop `land`); nút ← về màn dọc. `panel` (phòng online: tab Người chơi / Nước đi /
 * Chat / Người xem) có thì thêm nút Phòng mở tấm `sheet` bên phải (chơi với máy không có). `push` (bàn có bố cục ngang
 * hẹp — SIDE_GAMES, cha truyền `land="side"` khi tấm mở): tấm thành cột 300px, ĐẨY bàn sang trái thay vì phủ mờ đè lên.
 */
export default function LandFrame({ title, onClose, panel, sheet, onSheet, push, children }) {
  const portrait = usePortrait()
  if (typeof document === 'undefined') return null
  const side = !!(panel && sheet && push)
  // Ô bàn: bình thường giữ đúng tỉ lệ 844 × 390; tấm Phòng chơi đang đẩy thì lấy hết phần còn lại (bàn tự co — useFit).
  const box = side
    ? { width: '100%', height: '100%' }
    : { width: `min(100%, calc(${portrait ? '100dvw' : '100dvh'} * 844 / 390))`, height: `min(100%, calc(${portrait ? '100dvh' : '100dvw'} * 390 / 844))` }
  const close = (
    <button type="button" onClick={() => onSheet(false)} aria-label={t('common.close')} title={t('common.close')} style={{
      width: 28, height: 28, borderRadius: 8, display: 'grid', placeItems: 'center', cursor: 'pointer', flexShrink: 0,
      background: 'transparent', color: G.soft, border: '1px solid ' + G.lineHi,
    }}><Icon name="x" size={14} /></button>
  )
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: '#0b1730', color: G.text, overflow: 'hidden' }}>
      <div style={{
        position: 'absolute', left: 0, top: 0, width: portrait ? '100dvh' : '100dvw', height: portrait ? '100dvw' : '100dvh', transformOrigin: '0 0',
        transform: portrait ? 'translateX(100dvw) rotate(90deg)' : 'none', display: 'flex', overflow: 'hidden',
      }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 0, display: 'grid', placeItems: 'center' }}>
          <div style={{ ...box, display: 'flex', flexDirection: 'column' }}>{children}</div>
          <div style={{ position: 'absolute', left: 10, top: 8, display: 'flex', alignItems: 'center', gap: 8, zIndex: 40 }}>
            <button type="button" onClick={onClose} aria-label={t('games.landOff')} title={t('games.landOff')} style={{
              width: 30, height: 30, borderRadius: 9, display: 'grid', placeItems: 'center', cursor: 'pointer', flexShrink: 0,
              background: 'rgba(4,8,20,.5)', color: G.soft, border: '1px solid ' + G.lineHi,
            }}><Icon name="arrow-left" size={15} /></button>
            <span style={{ font: '800 15px/1.2 var(--font-display)', whiteSpace: 'nowrap' }}>{title}</span>
          </div>
          {/* Nút mở lại tấm (đóng bằng × thì tìm ở đây): góc phải trên, màu xanh ngọc + icon chat cho dễ thấy. */}
          {panel && !side && (
            <button type="button" onClick={() => onSheet(true)} aria-label={t('games.room.openPanel')} title={t('games.room.openPanel')} style={{
              ...btn('soft', { sm: true }), position: 'absolute', right: 10, top: 8, height: 30, padding: '0 10px', zIndex: 40,
              border: '1px solid rgba(0,178,169,.4)', background: 'rgba(0,178,169,.14)', color: '#2FCCC3',
            }}><Icon name="message-circle" size={15} />{t('games.room.panelShort')}</button>
          )}
        </div>
        {side && (
          <aside aria-label={t('games.room.panel')} style={{ width: 300, flexShrink: 0, boxSizing: 'border-box', padding: '10px 12px', background: '#0E1626', borderLeft: '1px solid #2E3E5C', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexShrink: 0 }}>
              <span style={{ font: '700 13px/1 var(--font-sans)', color: G.soft }}>{t('games.room.panel')}</span>
              {close}
            </div>
            {panel}
          </aside>
        )}
        {panel && sheet && !push && (
          <div style={{ position: 'absolute', inset: 0, zIndex: 45 }}>
            <button type="button" aria-label={t('common.close')} onClick={() => onSheet(false)} style={{ position: 'absolute', inset: 0, background: 'rgba(2,6,16,.6)', border: 0, cursor: 'default' }} />
            <div role="dialog" aria-label={t('games.room.panel')} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 340, maxWidth: '90%', padding: '10px 12px', background: '#0E1626', borderLeft: '1px solid #2E3E5C', boxShadow: '-20px 0 50px rgba(0,0,0,.6)', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>{panel}</div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
