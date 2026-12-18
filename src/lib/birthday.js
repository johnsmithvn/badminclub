// Sự kiện sinh nhật (BirthdayEvent.jsx): ai sinh nhật hôm nay, và chọn mẫu lời chúc.
// `birthday` là 'YYYY-MM-DD' từ `club_members.birthday` (0115), `today` là 'YYYY-MM-DD'.

const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0

/** Hôm nay có phải sinh nhật không. Sinh 29/2 thì năm không nhuận chúc vào 28/2. */
export function isBirthday(birthday, today) {
  if (!birthday || !today) return false
  const md = String(birthday).slice(5, 10)
  const tmd = String(today).slice(5, 10)
  if (md === '02-29' && !leap(Number(today.slice(0, 4)))) return tmd === '02-28'
  return md === tmd
}

/** Thành viên đang hoạt động có sinh nhật hôm nay, xếp theo tên cho banner đứng yên thứ tự. */
export const birthdaysToday = (members, today) => (members || [])
  .filter((m) => m.active !== false && isBirthday(m.birthday, today))
  .sort((a, b) => String(a.name).localeCompare(String(b.name), 'vi'))

/**
 * Ô gõ ngày sinh (BirthdayInput.jsx): chuỗi người gõ → 'dd/mm/yyyy', tự chèn '/'.
 * Gõ số liền ("12051990") hay tự gõ dấu phân cách ("1/5/1990", "1-5-1990") đều được; phần
 * ngày/tháng một chữ số mà đã gõ dấu phân cách sau nó thì tự đệm 0.
 */
export function maskDmy(raw) {
  const parts = String(raw || '').split(/\D+/)
  const d = parts
    .map((p, i) => (i < 2 && i < parts.length - 1 && p.length === 1 ? '0' + p : p))
    .join('').slice(0, 8)
  return d.slice(0, 2) + (d.length > 2 ? '/' + d.slice(2, 4) : '') + (d.length > 4 ? '/' + d.slice(4) : '')
}

/**
 * 'dd/mm/yyyy' → 'YYYY-MM-DD'. Rỗng → ''. Chưa gõ xong hoặc sai ngày (31/02, năm < 1900, ngày
 * trong tương lai so với `today`) → null.
 */
export function dmyToIso(text, today) {
  const s = String(text || '').trim()
  if (!s) return ''
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s)
  if (!m) return null
  const [, dd, mm, yyyy] = m
  const y = Number(yyyy), mo = Number(mm), day = Number(dd)
  const dim = [31, leap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]
  if (y < 1900 || !dim || day < 1 || day > dim) return null
  const iso = `${yyyy}-${mm}-${dd}`
  return today && iso > today ? null : iso
}

/** 'YYYY-MM-DD' → 'dd/mm/yyyy' ('' nếu trống). */
export const isoToDmy = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')

/** Mẫu lời chúc 0..n-1 theo người + năm: cố định trong ngày, sang năm đổi mẫu khác. */
export function pickVariant(id, year, n) {
  let h = Number(year) || 0
  for (const c of String(id || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h % n
}
