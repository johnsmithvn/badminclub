// node src/__tests__/lib/birthday.test.js
import assert from 'node:assert/strict'
import { birthdaysToday, isBirthday, pickVariant } from '#lib/birthday.js'

// Khớp ngày/tháng, bỏ qua năm sinh.
assert.equal(isBirthday('1995-12-18', '2026-12-18'), true)
assert.equal(isBirthday('1995-12-17', '2026-12-18'), false)
assert.equal(isBirthday(null, '2026-12-18'), false)
assert.equal(isBirthday('', '2026-12-18'), false)

// Sinh 29/2: năm nhuận chúc đúng 29/2, năm thường chúc vào 28/2 — không năm nào bị bỏ sót.
assert.equal(isBirthday('2000-02-29', '2028-02-29'), true)
assert.equal(isBirthday('2000-02-29', '2028-02-28'), false, 'năm nhuận thì đợi tới 29/2')
assert.equal(isBirthday('2000-02-29', '2027-02-28'), true)
assert.equal(isBirthday('2000-02-29', '2100-02-28'), true, '2100 không nhuận')
assert.equal(isBirthday('1990-02-28', '2027-02-28'), true)

// Người ngưng hoạt động không lên banner; thứ tự theo tên.
const ms = [
  { id: 'a', name: 'Trường', birthday: '1990-12-18' },
  { id: 'b', name: 'Hương', birthday: '1992-12-18' },
  { id: 'c', name: 'Mai', birthday: '1992-12-18', active: false },
  { id: 'd', name: 'Khải', birthday: '1992-12-19' },
  { id: 'e', name: 'Hoa' },
]
assert.deepEqual(birthdaysToday(ms, '2026-12-18').map((m) => m.id), ['b', 'a'])
assert.deepEqual(birthdaysToday(undefined, '2026-12-18'), [])

// Mẫu lời chúc: luôn trong khoảng, cố định cho cùng người + năm.
for (const id of ['a', 'b', 'uuid-1234', '']) {
  const v = pickVariant(id, 2026, 3)
  assert.ok(v >= 0 && v < 3)
  assert.equal(pickVariant(id, 2026, 3), v)
}

console.log('birthday check: OK')
