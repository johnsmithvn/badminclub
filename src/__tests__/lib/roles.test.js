// node --test — Ma trận quyền 3 vai: cờ · route · "xem như".
// Bản đồ đầy đủ: src/__tests__/README.md
//
// Vì sao đáng test dù chỉ là tra bảng: ma trận này tồn tại ở HAI NƠI — `src/config/permissions.json`
// cho client và bảng `role_permissions` seed trong `0001_init.sql` cho RLS. Lệch nhau thì UI mở ra
// một thứ mà Supabase từ chối, và người dùng chỉ nhận được lỗi không hiểu.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ROLE_KEYS, ROLES, allowedRoutes, can, effRoute, footerSlots, membersWithPerm, roleDesc, roleName, viewAsOptions } from '#lib/roles.js'
import perm from '#config/permissions.json' with { type: 'json' }
import { ROUTE_KEYS } from '#routes'


/* ---------- cờ quyền ---------- */

assert.deepEqual(ROLE_KEYS, ['owner', 'treasurer', 'member'],
  'thứ tự vai là thứ tự MẠNH → YẾU, viewAsOptions cắt mảng theo đúng nó')

assert.equal(can('owner', 'money'), true)
assert.equal(can('owner', 'settings'), true)
assert.equal(can('treasurer', 'money'), true)
assert.equal(can('treasurer', 'sessions'), true, 'thủ quỹ sửa được buổi tập/điểm danh')
assert.equal(can('treasurer', 'assign'), true, 'thủ quỹ sửa được chia sân')
assert.equal(can('treasurer', 'members'), false, 'thủ quỹ xem được thành viên nhưng không sửa')
assert.equal(can('treasurer', 'settings'), false, 'thủ quỹ xem được Cài đặt nhưng không sửa')
assert.equal(can('member', 'assign'), false, 'thành viên chỉ XEM sơ đồ sân')
assert.equal(can('member', 'money'), false, 'thành viên chỉ XEM tiền')
assert.equal(can('member', 'viewAll'), true, 'thành viên xem được toàn bộ')
assert.deepEqual(perm.flags.member, ['viewAll', 'games'], 'thành viên chỉ có cờ viewAll + games')
assert.ok(ROLE_KEYS.every((r) => can(r, 'games')), 'mini-game mở cho mọi vai (2026-12-04)')
assert.equal(can('vai lạ', 'money'), false, 'vai không có trong ma trận thì không được gì, không throw')
assert.equal(can('owner', 'cờ lạ'), false)

/* ---------- KHỚP VỚI SEED TRONG DB ---------- */
// `role_permissions` là nguồn RLS dùng; `permissions.json` là nguồn UI dùng. Đây là chỗ duy nhất
// hai file đó được so với nhau — lệch thì test đỏ ngay, không đợi tới lúc user bấm.

const sql = readFileSync('supabase/migrations/0001_init.sql', 'utf8')
const COLS = ['money', 'members', 'sessions', 'assign', 'settings', 'viewAll']
// Cắt đúng khối INSERT: chữ 'owner' còn xuất hiện ở enum club_role và ở create_club.
const seedBlock = sql.split('INSERT INTO role_permissions VALUES')[1]
assert.ok(seedBlock, 'không tìm thấy seed role_permissions trong 0001_init.sql')
const seedRows = [...seedBlock.split(';')[0].matchAll(/\('(\w+)',([^)]+)\)/g)]
assert.equal(seedRows.length, ROLE_KEYS.length, 'phải đọc được đủ 3 dòng seed role_permissions')

seedRows.forEach(([, role, rest]) => {
  const bits = rest.split(',').map((x) => x.trim() === 'true')
  assert.equal(bits.length, COLS.length, 'seed ' + role + ' phải có đủ 6 cờ')
  const fromSql = COLS.filter((_, i) => bits[i])
  assert.deepEqual(
    // 'games' là cờ chỉ của UI (ẩn/hiện mini-game), RLS không dùng nên seed SQL không có cột này.
    (perm.flags[role] || []).filter((f) => f !== 'games').sort(),
    fromSql.sort(),
    'permissions.json và seed role_permissions LỆCH NHAU ở vai ' + role
  )
})

/* ---------- route ---------- */

assert.equal(allowedRoutes('owner'), null, 'owner vào được tất cả — null nghĩa là không giới hạn')
assert.equal(allowedRoutes('treasurer'), null, 'treasurer vào được tất cả để xem')
assert.equal(allowedRoutes('member'), null, 'member vào được tất cả để xem')

assert.equal(effRoute('member', 'fund'), 'fund')
assert.equal(effRoute('member', 'settings'), 'settings')
assert.equal(effRoute('owner', 'settings'), 'settings')

/* ---------- BẤT BIẾN: vào được mà không có cờ ghi thì màn hình PHẢI chỉ đọc ---------- */

const ROUTE_WRITE_FLAG = {
  sessions: 'sessions', session: 'sessions', schedules: 'sessions',
  members: 'members', settings: 'settings',
  debts: 'money', fund: 'money',
}
/** Cặp `vai:route` đã rà tay và xác nhận màn hình có chặn ghi. */
const READ_ONLY_OK = new Set([
  'treasurer:members', 'treasurer:settings',
  'member:sessions', 'member:session', 'member:schedules',
  'member:members', 'member:settings',
  'member:debts', 'member:fund',
])

ROLE_KEYS.forEach((role) => {
  const routes = allowedRoutes(role) || ROUTE_KEYS
  routes.forEach((route) => {
    const flag = ROUTE_WRITE_FLAG[route]
    if (!flag || can(role, flag)) return
    assert.ok(
      READ_ONLY_OK.has(role + ':' + route),
      'vai `' + role + '` vào được `' + route + '` mà không có cờ `' + flag + '`. ' +
      'Màn đó phải CHẶN GHI (gác bằng can(role, \'' + flag + '\')) rồi mới thêm vào READ_ONLY_OK — ' +
      'không thì RLS từ chối và kẹt cả hàng đợi đồng bộ.'
    )
  })
})

/* ---------- "xem như": chỉ vai của mình hoặc YẾU HƠN ---------- */
// Cho tự nâng quyền thì UI mở ra nhưng RLS vẫn chặn — người dùng chỉ nhận lỗi không hiểu.

assert.deepEqual(viewAsOptions('owner'), ROLE_KEYS, 'owner xem được như mọi vai')
assert.deepEqual(viewAsOptions('treasurer'), ['treasurer', 'member'])
assert.deepEqual(viewAsOptions('member'), ['member'], 'vai yếu nhất chỉ có chính nó')
assert.ok(!viewAsOptions('treasurer').includes('owner'), 'KHÔNG được tự nâng lên vai mạnh hơn')
assert.deepEqual(viewAsOptions('vai lạ'), ROLE_KEYS, 'vai không nhận ra thì trả cả danh sách, không crash')

/* ---------- nhãn ---------- */

assert.equal(ROLES.length, ROLE_KEYS.length)
ROLE_KEYS.forEach((r) => {
  assert.ok(roleName(r) && !roleName(r).includes('roles.'), 'thiếu nhãn i18n cho vai ' + r)
  assert.ok(roleDesc(r) && !roleDesc(r).includes('roles.'), 'thiếu mô tả i18n cho vai ' + r)
})

/* ---------- footerSlots: 5 slot mobile (Handoff §1.2 & §B3) ---------- */
assert.deepEqual(
  footerSlots('owner'),
  ['home', 'matches', 'leaderboard', 'badges', 'more'],
  'owner: home, matches, leaderboard, badges, more'
)
assert.deepEqual(
  footerSlots('treasurer'),
  ['home', 'matches', 'leaderboard', 'badges', 'more'],
  'treasurer: home, matches, leaderboard, badges, more'
)
assert.deepEqual(
  footerSlots('member'),
  ['home', 'matches', 'leaderboard', 'badges', 'more'],
  'member: home, matches, leaderboard, badges, more'
)
assert.equal(footerSlots('owner').length, 5, 'số slot luôn luôn là 5')
assert.equal(footerSlots('member').length, 5, 'số slot luôn luôn là 5')

/* ---------- membersWithPerm: ai là người PHẢI xử lý một yêu cầu ---------- */
//
// Dùng làm danh sách người nhận cho `claim_submitted` (khai đã chuyển tiền) và
// `member_change_requested` (xin đổi hồ sơ). Sai ở đây = yêu cầu nằm im không ai được báo,
// hoặc ngược lại: cả CLB bị rung điện thoại vì một việc không phải của họ.
const roster = [
  { id: 'o1', role: 'owner', userId: 'u1', active: true },
  { id: 't1', role: 'treasurer', userId: 'u2', active: true },
  { id: 'm1', role: 'member', userId: 'u3', active: true },
  { id: 't2', role: 'treasurer', userId: 'u4', active: false },
  { id: 'o2', role: 'owner', userId: null, active: true },
]

assert.deepEqual(
  membersWithPerm(roster, 'money'), ['o1', 't1'],
  'tiền: chủ CLB + thủ quỹ. Sót một người là phiếu khai nằm im tới khi có người tình cờ mở Công nợ'
)
assert.deepEqual(
  membersWithPerm(roster, 'members'), ['o1'],
  'hồ sơ: chỉ chủ CLB bấm được Duyệt/Từ chối — báo cho thủ quỹ là báo cho người không làm gì được'
)
assert.equal(
  membersWithPerm(roster, 'money').includes('t2'), false,
  'người đã ngưng hoạt động không còn trách nhiệm xử lý'
)
assert.equal(
  membersWithPerm(roster, 'money').includes('o2'), false,
  'chưa liên kết tài khoản thì RLS notifications không cho đọc — dòng gửi đi là rác chiếm chỗ'
)
assert.deepEqual(membersWithPerm(null, 'money'), [], 'CLB rỗng không được throw')
assert.deepEqual(membersWithPerm([{ id: 'x' }], 'money'), [], 'thiếu role/userId thì bỏ qua, không throw')

console.log('lib/roles check: OK')

