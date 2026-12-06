import { t } from '#i18n'
import { CARD } from '#components/games/stage.js'
import { RANK_FACES, rankOf, SUIT_MARKS, suitOf } from '#lib/games/tienlen.js'

// Lá bài tây dùng chung cho các game bài (Tiến lên, Xì dách, Phỏm, Ba cây): lá c = hạng * 4 + chất. Hạng 0 là gì tuỳ game
// — `faces` = bảng tên hạng của game đó (mặc định Tiến lên: 3 … 2; Phỏm / Ba cây truyền RANK_FACES của phom.js: A … K).
// Vẽ theo bản thiết kế "Tien Len": mặt ngà, lưng sọc đỏ — là một "vật" nên viết cứng màu, giữ nguyên ở sáng / tối
// (DESIGN.md §2.4). Bảng màu `CARD` ở stage.js — Bài bịp (bộ Q/K/A/Joker riêng) dùng chung.

const radius = (w) => (w >= 70 ? 8 : w >= 40 ? 7 : 5)

// Hình J / Q / K (bản thiết kế "Lá J Q K vẽ hình", 2026-12-05): khung 100 × 140, nửa trên vẽ người (Bồi cầm giáo, Đầm cầm
// hoa, Già cầm kiếm), nửa dưới xoay 180° như bài thật. Chất đỏ: áo đỏ viền xanh than; chất đen: áo xanh than viền đỏ.
// Hình cố định trong file — không có dữ liệu người dùng — nên chèn thẳng chuỗi SVG (như lá của Bài bịp).
const INK = '#2A1F14', SKIN = '#F4D5B2', GOLD = '#E8B53A', CREAM = '#FBF7EE', STEEL = '#DDE3EA'
const { red: RED, black: BLACK } = CARD
const NAVY = '#24407E'
const SUIT = {
  s: (f) => `<path d="M5 0 C6 2 10 4 10 6.4 C10 8 8.8 9 7.4 9 C6.6 9 6 8.6 5.6 8 L6.4 10 L3.6 10 L4.4 8 C4 8.6 3.4 9 2.6 9 C1.2 9 0 8 0 6.4 C0 4 4 2 5 0 Z" fill="${f}"/>`,
  c: (f) => `<circle cx="5" cy="2.6" r="2.4" fill="${f}"/><circle cx="2.5" cy="6.3" r="2.4" fill="${f}"/><circle cx="7.5" cy="6.3" r="2.4" fill="${f}"/><path d="M4.4 6 L3.6 10 L6.4 10 L5.6 6 Z" fill="${f}"/>`,
  d: (f) => `<path d="M5 0 L9 5 L5 10 L1 5 Z" fill="${f}"/>`,
  h: (f) => `<path d="M5 9.6 C1.4 6.6 0 4.6 0 2.8 C0 1.2 1.2 0 2.7 0 C3.8 0 4.6 .7 5 1.6 C5.4 .7 6.2 0 7.3 0 C8.8 0 10 1.2 10 2.8 C10 4.6 8.6 6.6 5 9.6 Z" fill="${f}"/>`,
}
const isRed = (s) => s === 'd' || s === 'h'
const pip = (s, x, y, size) => `<g transform="translate(${x} ${y}) scale(${size / 10})">${SUIT[s](isRed(s) ? RED : BLACK)}</g>`
const o = `stroke="${INK}" stroke-width=".8" stroke-linejoin="round"`
const thin = `stroke="${INK}" stroke-width=".55" stroke-linejoin="round"`
const ROBE = 'M19.5 70 L19.5 60 C23 51 33 47.5 41 46.5 L59 46.5 C67 47.5 77 51 80.5 60 L80.5 70 Z'
const eyes = (y) => `<path d="M45.8 ${y} h2.5 M51.7 ${y} h2.5" stroke="${INK}" stroke-width="1" stroke-linecap="round"/>`
  + `<path d="M45.4 ${y - 2.2} q1.6 -1 3.2 0 M51.4 ${y - 2.2} q1.6 -1 3.2 0" fill="none" stroke="${INK}" stroke-width=".6"/>`
  + `<path d="M50 ${y + .6} l-1 3.2 h1.6" fill="none" stroke="${INK}" stroke-width=".6"/>`
function king(P, S, s) {
  return `<path d="${ROBE}" fill="${P}" ${o}/>`
    + [[27, 63], [32, 57.5], [73, 63], [68, 57.5], [24, 67.5], [76, 67.5]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1" fill="${GOLD}"/>`).join('')
    + `<path d="M41 46.5 L50 70 L59 46.5 Z" fill="${S}" ${o}/><path d="M41.4 46.5 L50 69 L58.6 46.5" fill="none" stroke="${GOLD}" stroke-width="1.8"/>`
    + `<ellipse cx="50" cy="33" rx="9.6" ry="10.2" fill="#EEE8DC" ${o}/>`
    + `<ellipse cx="50" cy="33" rx="7.4" ry="8.4" fill="${SKIN}" ${o}/>` + eyes(31.4)
    + `<path d="M42.3 35 C42.8 45 46 50.5 50 51.8 C54 50.5 57.2 45 57.7 35 C55.5 39.5 52.5 40.5 50 40.5 C47.5 40.5 44.5 39.5 42.3 35 Z" fill="#EEE8DC" ${o}/>`
    + `<path d="M47 43 q1 4 3 6.4 M53 43 q-1 4 -3 6.4" fill="none" stroke="#B3AB9B" stroke-width=".6"/>`
    + `<path d="M45.2 38.6 C47.2 36.6 49 37.4 50 38.2 C51 37.4 52.8 36.6 54.8 38.6 C52.6 38.4 51.2 39 50 39.6 C48.8 39 47.4 38.4 45.2 38.6 Z" fill="#EEE8DC" ${thin}/>`
    + `<path d="M37 46.8 C43 50.6 57 50.6 63 46.8 L61.6 44.2 C56 47 44 47 38.4 44.2 Z" fill="${CREAM}" ${o}/>`
    + [[42.5, 47.6], [50, 48.7], [57.5, 47.6]].map(([x, y]) => `<path d="M${x} ${y - .9} l.7 1.8 h-1.4 Z" fill="${INK}"/>`).join('')
    + `<path d="M41 24.5 L41.6 14 L45.6 19 L50 11.6 L54.4 19 L58.4 14 L59 24.5 Z" fill="${GOLD}" ${o}/>`
    + `<rect x="40.4" y="22.6" width="19.2" height="4" rx=".8" fill="${GOLD}" ${o}/>`
    + `<circle cx="50" cy="24.6" r="1.3" fill="${S}"/><circle cx="45" cy="24.6" r=".9" fill="${P}"/><circle cx="55" cy="24.6" r=".9" fill="${P}"/>`
    + [[41.6, 14], [50, 11.6], [58.4, 14]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.1" fill="${GOLD}" ${thin}/>`).join('')
    + `<path d="M69 15.4 L70 12.2 L71 15.4 L71 48.6 L69 48.6 Z" fill="${STEEL}" ${o}/><path d="M70 16 V47.6" stroke="#AEB7C2" stroke-width=".5"/>`
    + `<rect x="64.6" y="48.6" width="10.8" height="2.4" rx="1" fill="${GOLD}" ${o}/>`
    + `<rect x="69" y="51" width="2" height="6" fill="#7A4A22" ${thin}/><circle cx="70" cy="58.4" r="1.6" fill="${GOLD}" ${thin}/>`
    + pip(s, 22.5, 17, 9)
}
function queen(P, S, s) {
  const hair = '#8A5A2B'
  return `<path d="M40.6 30 C38.4 40 37.6 49 39.4 55.5 C41 54 42.6 52 43.6 49.5 C42.6 44 42.6 37 44 31 Z" fill="${hair}" ${o}/>`
    + `<path d="M59.4 30 C61.6 40 62.4 49 60.6 55.5 C59 54 57.4 52 56.4 49.5 C57.4 44 57.4 37 56 31 Z" fill="${hair}" ${o}/>`
    + `<path d="M38.5 46.6 C42 53 58 53 61.5 46.6 L55.5 40 L44.5 40 Z" fill="${SKIN}" ${o}/>`
    + `<path d="M19.5 70 L19.5 60 C23 51 32 47.5 38.5 46.6 C42 53 58 53 61.5 46.6 C68 47.5 77 51 80.5 60 L80.5 70 Z" fill="${P}" ${o}/>`
    + `<path d="M38.5 46.6 C42 53 58 53 61.5 46.6" fill="none" stroke="${GOLD}" stroke-width="1.6"/>`
    + `<path d="M45 52.4 L50 70 L55 52.4 C53.4 52.9 46.6 52.9 45 52.4 Z" fill="${S}" ${o}/><path d="M45.4 52.6 L50 69 L54.6 52.6" fill="none" stroke="${GOLD}" stroke-width="1.2"/>`
    + [[28, 62], [72, 62], [33, 66], [67, 66]].map(([x, y]) => `<path d="M${x} ${y - 1.6} l1.6 1.6 l-1.6 1.6 l-1.6 -1.6 Z" fill="${GOLD}"/>`).join('')
    + `<path d="M43.6 46 C46 49.4 54 49.4 56.4 46" fill="none" stroke="${GOLD}" stroke-width="1"/><circle cx="50" cy="48.6" r="1.2" fill="${S}" ${thin}/>`
    + `<ellipse cx="50" cy="31.6" rx="9.2" ry="9.6" fill="${hair}" ${o}/>`
    + `<ellipse cx="50" cy="33.6" rx="7" ry="8.2" fill="${SKIN}" ${o}/>`
    + `<path d="M43 30.4 C45 25.6 55 25.6 57 30.4 C54 28.8 46 28.8 43 30.4 Z" fill="${hair}"/>` + eyes(32.6)
    + `<circle cx="46.2" cy="36.2" r="1.2" fill="#EE9A92" opacity=".6"/><circle cx="53.8" cy="36.2" r="1.2" fill="#EE9A92" opacity=".6"/>`
    + `<path d="M48.2 38.4 Q50 39.8 51.8 38.4 Q50 37.8 48.2 38.4 Z" fill="#C0392B"/>`
    + `<path d="M43 25.6 L43.8 17.6 L46.8 21.4 L50 15.6 L53.2 21.4 L56.2 17.6 L57 25.6 Z" fill="${GOLD}" ${o}/>`
    + `<rect x="42.6" y="23.8" width="14.8" height="3" rx=".8" fill="${GOLD}" ${o}/><circle cx="50" cy="25.3" r="1" fill="${S}"/>`
    + [[43.8, 17.6], [50, 15.6], [56.2, 17.6]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1" fill="${CREAM}" ${thin}/>`).join('')
    + `<path d="M67 57 C66.6 49 67.4 41 68.6 33" fill="none" stroke="#2E7D4F" stroke-width="1.3"/>`
    + `<path d="M67.2 46 C63.6 44.6 62.6 42 63 40.4 C65.6 41 67 43 67.2 46 Z" fill="#3C8D5A" ${thin}/>`
    + [[0, -2.6], [2.47, -.8], [1.53, 2.1], [-1.53, 2.1], [-2.47, -.8]].map(([dx, dy]) => `<circle cx="${68.6 + dx}" cy="${30.2 + dy}" r="2.3" fill="#E0607E" ${thin}/>`).join('')
    + `<circle cx="68.6" cy="30.2" r="1.4" fill="${GOLD}"/>`
    + pip(s, 22.5, 17, 9)
}
function jack(P, S, s) {
  const hair = '#6B3E1F'
  return `<path d="${ROBE}" fill="${P}" ${o}/>`
    + `<path d="M24 62 L32 54 M27 66.5 L36.5 56 M76 62 L68 54 M73 66.5 L63.5 56" stroke="${S}" stroke-width="1.5"/>`
    + `<path d="M48 47 L48 70 L52 70 L52 47 Z" fill="${GOLD}" ${thin}/>`
    + [55, 61, 67].map((y) => `<circle cx="50" cy="${y}" r=".9" fill="${S}"/>`).join('')
    + `<path d="M46 40 L46 47 L54 47 L54 40 Z" fill="${SKIN}" ${o}/>`
    + `<path d="M39.5 45.6 L50 51.6 L60.5 45.6 L59 43.4 L50 48 L41 43.4 Z" fill="${CREAM}" ${o}/>`
    + `<path d="M40.8 32 C40.4 37.4 41 41.4 43 43 L44.6 37 L55.4 37 L57 43 C59 41.4 59.6 37.4 59.2 32 C58 25 42 25 40.8 32 Z" fill="${hair}" ${o}/>`
    + `<ellipse cx="50" cy="34" rx="6.9" ry="8" fill="${SKIN}" ${o}/>`
    + `<path d="M43.2 31 C45 27 55 27 56.8 31 C54 29.8 46 29.8 43.2 31 Z" fill="${hair}"/>` + eyes(33)
    + `<path d="M48.3 38.8 Q50 39.8 51.7 38.8" fill="none" stroke="${INK}" stroke-width=".8"/>`
    + `<path d="M39.2 27.4 C39.6 19.6 49 16.6 56 17.6 C61.4 18.4 63.6 21.6 62.2 25.4 C55 24.4 46 25.2 39.2 27.4 Z" fill="${S}" ${o}/>`
    + `<path d="M39.2 27.4 C46 25.2 55 24.4 62.2 25.4 L62 27.6 C55 26.8 46.4 27.4 39.6 29.6 Z" fill="${GOLD}" ${thin}/>`
    + `<path d="M56.6 20.4 C60 14.4 66.4 10.6 73.4 10.4 C69.4 13.6 64.6 17.8 59.6 22.4 Z" fill="#F4EFE3" ${o}/>`
    + `<path d="M58 21.4 C63 16.4 67.6 13 72.4 10.8" fill="none" stroke="#B3AB9B" stroke-width=".6"/>`
    + `<rect x="29.4" y="17.2" width="2" height="49" fill="#8A5A2B" ${thin}/>`
    + `<path d="M30.4 11.8 L32 17.4 L28.8 17.4 Z" fill="${STEEL}" ${thin}/>`
    + `<path d="M31.4 19 C36.6 19.6 38.4 23.2 37.6 27.4 C35.6 26 33.6 25.6 31.4 26 Z" fill="${STEEL}" ${thin}/>`
    + `<path d="M29.4 21 L25.6 23 L29.4 24.4 Z" fill="${STEEL}" ${thin}/>`
    + pip(s, 68.5, 29, 9)
}
const FIGURES = { J: jack, Q: queen, K: king }
const SUIT_KEY = 'scdh' // theo thứ tự SUIT_MARKS: ♠ ♣ ♦ ♥
const idx = (rank, s, col) => `<text x="9.6" y="21" text-anchor="middle" style="font: 700 16px var(--font-sans)" fill="${col}">${rank}</text>` + pip(s, 5, 25, 9.2)
const ART = new Map()
function figureArt(rank, s) {
  const key = rank + s
  if (!ART.has(key)) {
    const col = isRed(s) ? RED : BLACK
    const P = isRed(s) ? RED : NAVY
    const S = isRed(s) ? NAVY : RED
    const half = FIGURES[rank](P, S, s)
    ART.set(key, `<rect x="17" y="9" width="66" height="122" rx="2.5" fill="#FFF6E0"/>`
      + `<g>${half}</g><g transform="rotate(180 50 70)">${half}</g>`
      + `<path d="M17.8 70 H82.2" stroke="${GOLD}" stroke-width="1.4"/>`
      + `<rect x="17" y="9" width="66" height="122" rx="2.5" fill="none" stroke="${GOLD}" stroke-width="1.6"/>`
      + `<rect x="19.2" y="11.2" width="61.6" height="117.6" rx="1.6" fill="none" stroke="${P}" stroke-width=".6" opacity=".5"/>`
      + idx(rank, s, col) + `<g transform="rotate(180 50 70)">${idx(rank, s, col)}</g>`)
  }
  return ART.get(key)
}

/** Mặt lá phủ kín khung cha (position: relative). Lá to (≥ 56px) in góc như bài thật, J Q K có hình; lá nhỏ in giữa cho dễ đọc. */
export function CardFace({ c, w, h = Math.round(w * 1.42), faces = RANK_FACES }) {
  const suit = SUIT_MARKS[suitOf(c)]
  const box = {
    position: 'absolute', inset: 0, borderRadius: radius(w), background: CARD.face, border: '1px solid ' + CARD.line,
    color: suitOf(c) >= 2 ? CARD.red : CARD.black, pointerEvents: 'none',
  }
  if (w < 56) {
    return (
      <span style={{ ...box, display: 'grid', placeItems: 'center', alignContent: 'center', gap: 1, font: `800 ${Math.max(10, Math.round(w * 0.36))}px/1 var(--font-sans)` }}>
        <span>{faces[rankOf(c)]}</span>
        <span style={{ fontWeight: 400 }}>{suit}</span>
      </span>
    )
  }
  const rank = faces[rankOf(c)]
  if (FIGURES[rank]) {
    return (
      <span style={box}>
        <svg viewBox="0 0 100 140" preserveAspectRatio="none" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
          dangerouslySetInnerHTML={{ __html: figureArt(rank, SUIT_KEY[suitOf(c)]) }} />
      </span>
    )
  }
  const big = w >= 70
  return (
    <span style={box}>
      <span style={{ position: 'absolute', left: big ? 6 : 5, top: big ? 5 : 4, font: `800 ${big ? 19 : 17}px/1 var(--font-sans)`, letterSpacing: '-.04em' }}>{faces[rankOf(c)]}</span>
      <span style={{ position: 'absolute', left: big ? 7 : 6, top: big ? 26 : 23, font: `400 ${big ? 15 : 13}px/1 var(--font-sans)` }}>{suit}</span>
      <span style={{ position: 'absolute', right: big ? 7 : 6, bottom: big ? 7 : 6, font: `400 ${Math.round(h / 3.1)}px/1 var(--font-sans)` }}>{suit}</span>
    </span>
  )
}

/**
 * Một lá. `onPick` có thì là nút chọn được (nhô lên khi `on`); `back` = lá úp; `dim` = mờ (khoá);
 * `mark` = nhãn nhỏ góc trên (Phỏm: lá đã ăn); `pop` = lật mở (gameFlip); `label` thay nhãn đọc màn hình.
 */
export default function Card({ c, w = 42, faces = RANK_FACES, on, onPick, back, dim, mark, pop, label }) {
  const ring = on ? '0 0 0 2px var(--border-focus-color), var(--shadow-md)' : mark ? '0 0 0 2px var(--status-transit), var(--shadow-xs)' : 'var(--shadow-xs)'
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={!onPick}
      aria-pressed={onPick ? !!on : undefined}
      aria-label={label || (back ? t('games.cardBack') : faces[rankOf(c)] + SUIT_MARKS[suitOf(c)] + (mark ? ' · ' + mark : ''))}
      style={{
        position: 'relative', width: w, height: Math.round(w * 1.42), padding: 0, flexShrink: 0, borderRadius: radius(w),
        background: back ? CARD.back : 'none', border: back ? '2px solid ' + CARD.backLine : 0, boxShadow: ring,
        opacity: dim ? 0.45 : 1, transform: on ? 'translateY(-10px)' : 'none',
        transition: 'transform var(--dur-fast) var(--ease-standard), opacity var(--dur-fast)',
        animation: pop ? 'gameFlip var(--dur-slow) var(--ease-standard) both' : 'none',
        cursor: onPick ? 'pointer' : 'default', touchAction: 'manipulation',
      }}
    >
      {!back && <CardFace c={c} w={w} faces={faces} />}
      {mark && !back && w >= 30 && (
        <span aria-hidden="true" style={{
          position: 'absolute', top: -7, right: -7, padding: '2px 4px', borderRadius: 99, font: '600 9px/1 var(--font-sans)',
          background: 'var(--status-transit-bg)', color: 'var(--status-transit-fg)', border: '1px solid var(--status-transit)',
        }}>{mark}</span>
      )}
    </button>
  )
}
