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

/** Mẫu lời chúc 0..n-1 theo người + năm: cố định trong ngày, sang năm đổi mẫu khác. */
export function pickVariant(id, year, n) {
  let h = Number(year) || 0
  for (const c of String(id || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h % n
}
