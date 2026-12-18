# DATABASE.md

**Version:** v2.0.0 · **Updated:** 2026-09-30

Schema đầy đủ: [`supabase/migrations/0001_init.sql`](../supabase/migrations/0001_init.sql) kèm các migration bổ sung `0002..0064`.
Đặc tả gốc: handoff `03-data-model.md`. File này nói **luật bất di bất dịch** và **chỗ shape
localStorage khác shape Postgres** — để lúc nối Supabase không đoán.

---

## 1. Sáu luật không được vi phạm

1. **Đa CLB từ đầu.** Mọi bảng nghiệp vụ có `club_id` (trừ `profiles`). Không làm single-tenant rồi vá.
2. **Tiền là `bigint` VND, không lưu số đã làm tròn.** Làm tròn chỉ ở tầng hiển thị (`fmt`/`fmtK`).
   Ngoại lệ duy nhất được làm tròn khi lưu: đơn giá một buổi tính trung bình.
3. **`transactions` là sổ quỹ duy nhất, append-only.** Số dư = `SUM(in) − SUM(out)`. Sửa sai
   bằng dòng đối ứng, không UPDATE.
   > **Hiện trạng:** `lib/ledger.js: ledger()` dựng sổ quỹ từ các bản ghi giao dịch và các dòng nghiệp vụ
   > đã chốt; `transactions` lưu dòng tiền thực tế và các khoản nhập tay (`ref_type='manual'`).
4. **Không xoá cứng.** Dùng `status` / `active` / `deleted_at` — dữ liệu dính tiền.
   > **GRANT và RLS là hai lớp khác nhau, thiếu lớp nào cũng chặn.** `GRANT` quyết định vai
   > `authenticated` có được đụng vào bảng không; `RLS` quyết định trong số đó thì thấy dòng nào.
   > RLS chặn thì trả **0 dòng**; thiếu GRANT thì báo **`permission denied for table X`**.
5. **Ngày buổi tập là `date`** (không `timestamptz`); **tháng là `char(7)`** dạng `2026-08`.
   Timezone Asia/Ho_Chi_Minh.
6. **Giá chốt tại thời điểm giao dịch.** `session_guests.price` lưu giá lúc đó, không join lại
   `guest_price_rules` về sau. Đổi bảng giá không được làm đổi số tiền buổi cũ.

---

## 2. Ba khái niệm KHÔNG được nhập một

| Bảng | Là gì | Ghi chú |
| --- | --- | --- |
| `profiles` | hồ sơ **tài khoản**, gắn 1-1 với `auth.users` | một người một tài khoản, dùng cho mọi CLB |
| `clubs` | một CLB, có mã 8 ký tự | quỹ mở đầu, cấu hình, 3 công tắc ghép tài khoản |
| `club_members` | hồ sơ **trong một CLB** | `user_id` **có thể NULL** = chủ CLB tạo tay |

`user_id IS NULL` là **trạng thái bình thường**, không phải dữ liệu lỗi: người đó vẫn điểm danh,
vẫn tính quỹ, vẫn chia sân. Một tài khoản có thể là `club_member` ở nhiều CLB **với vai khác nhau**.

### Hai hồ sơ, hai vòng đời — đừng gộp làm một

`profiles` và `club_members` có mấy cột tương ứng nhưng **không phải một cái là khung nhìn của
cái kia**. `club_members` là **bản sao tại thời điểm ghi**. Cặp cột tương ứng:

| `profiles` (tài khoản) | `club_members` (trong CLB) | Ghi chú |
| --- | --- | --- |
| `nick` | `name` | **TÊN HIỂN THỊ** — nằm trên mọi bảng điểm danh, dòng tiền, báo cáo. NOT NULL |
| `name` | `full_name` | tên đầy đủ, không bắt buộc, chỉ để đối chiếu — hiện nhỏ bên dưới |
| `phone` | `phone` | bên `profiles` là UNIQUE và đăng nhập được; bên CLB chỉ là liên lạc |
| `email` | `email` | bên `profiles` là **danh tính đăng nhập** (UNIQUE, khớp `auth.users`); bên CLB chỉ là liên lạc, không bắt buộc, không UNIQUE |
| `gender` · `level` | `gender` · `level` | `level` bên CLB phải thuộc `clubs.levels` của CLB đó |
| — | `start_level` ↔ `startLevel` | **chỉ** của CLB (0071). Trình dùng làm Elo xuất phát khi đã đổi trình vì tiến bộ; NULL = dùng `level`. Thành viên không tự sửa được (guard 0053) |
| — | `role` | **chỉ** của CLB (`owner`, `treasurer`, `member`), hồ sơ tài khoản không bao giờ đụng tới |

**Trình độ theo tháng.** `club_members.level` là bậc GỐC; mỗi lần duyệt đổi "từ tháng sau" ghi
thêm một dòng vào `member_levels (member_id, from_month, level)`. `money.js: levelOf(m, month)`
lấy mốc lớn nhất còn `<= month`, không có mốc nào thì dùng `level`. Cột `pending_level` /
`pending_level_from` **không còn dùng** từ 0011 (đã backfill sang bảng mới, giữ lại cho dữ liệu cũ).

**Trình độ và Elo (0071).** `member_levels` chỉ dùng cho TIỀN. Elo xuất phát lấy `start_level ?? level`
(`rating.js: seedLevelOf`). Đổi trình người đã đánh trận: chủ CLB chọn **Tiến bộ** (mặc định —
`start_level` giữ trình cũ, trận cũ không bị chấm lại) hoặc **Ghi nhầm từ đầu** (`start_level` = NULL,
app tính lại toàn bộ Elo ngay lúc lưu). Thành viên tự xin đổi trình, khi duyệt luôn tính là tiến bộ.
Người chưa đánh trận nào: sửa thẳng. Quy tắc: `rating.js: startLevelAfter`.

- Ghép tài khoản chỉ gắn `user_id` + `linked_at`. Mặc định **không** copy trường nào.
- Muốn lấy sang thì chủ CLB **tick từng trường trong 6 trường** ở màn duyệt → `approve_join_request(p_request, p_member_id, p_fields)` (`name`, `fullName`, `phone`, `email`, `gender`, `level`). `role` không bao giờ nằm trong `p_fields`; `level` chỉ ghi khi thuộc `clubs.levels` của CLB đó.
- Sau khi ghép, hai bên sống độc lập: đổi tên trong hồ sơ tài khoản **không** đổi tên trong CLB, và ngược lại. Bỏ ghép hay rời CLB thì bản ghi CLB **giữ nguyên** mọi giá trị.

**Ai sửa được gì:**

| Cái gì | Ai | Cơ chế |
| --- | --- | --- |
| hồ sơ tài khoản (trừ `email`, `username`) | chính chủ, ở `/tai-khoan` | policy `profiles_update_self` |
| `club_members.name` + `full_name` của chính mình | chính chủ, ở `/ca-nhan` | policy `cm_update_self_name` + trigger `cm_guard_self_update` (0010) chặn mọi cột khác |
| mọi cột còn lại của `club_members` | vai có cờ `members` | policy `cm_update` |
| `level` · `phone` của chính mình | xin → chủ CLB duyệt | `member_changes` |

0009 gỡ policy `cm_update_self` cũ vì nó **không giới hạn cột** — thành viên thường tự đặt
`role = 'owner'` được bằng một lệnh PostgREST. Bản thay thế ở 0010 chỉ mở đúng hai cột tên, và
trigger so bằng `to_jsonb(NEW) - 'name' - 'full_name'` nên cột mới thêm sau này tự động bị chặn.

`UNIQUE (club_id, user_id)` bảo đảm một tài khoản chỉ gắn 1 bản ghi trong 1 CLB. Ghép user vào
bản ghi B khi đang ở bản ghi A → A tự bị bỏ ghép (`appActions.js: linkMemberUser`,
`approve_join_request`).

**Bỏ ghép** = xoá `user_id`, **giữ nguyên** bản ghi và toàn bộ lịch sử điểm danh/tiền.

---

## 3. Nguồn của từng con số

Mọi con số tiền trong app thuộc **đúng một trong hai tầng**. Gộp hai tầng lại là đếm cùng một
số tiền hai lần.

Chỉ còn MỘT tầng: **Sổ quỹ** — tiền thật đã đổi tay, có chứng từ, lưu ở `transactions`, phải
khớp số dư tài khoản ngân hàng.

> **Tầng B (giá thành từng buổi) đã bị gỡ bỏ.** Cùng với module Kho cầu: không còn định mức,
> đếm ống, kiểm kho, giá bình quân, hay card "Giá thành buổi này". Tiền cầu giờ ghi tay ở Sổ quỹ
> qua hạng mục `shuttle` như mọi khoản chi khác.

Tiền sân ra khỏi quỹ khi chuyển cho chủ sân theo hoá đơn tháng. Ghi thêm chi theo từng buổi là
đếm hai lần.

| Con số hiển thị | Tính từ | Hàm |
| --- | --- | --- |
| Số dư quỹ | `transactions` / bản ghi sổ quỹ | `ledger.js: fundBalance` |
| Thu/chi tháng | `transactions` trong tháng, **trừ** "Số dư mang sang" | `ledger.js: monthFlow` |
| Tiền sân của buổi | `session_courts.cost` nếu đã chốt; chưa chốt thì `courts.price_per_hour` × số giờ | `money.js: rowCost` → `courtNet` |
| Ai phải đóng quỹ tháng | `group_memberships` của tháng đó, `state='fixed'` | `money.js: groupMembers` |
| Đơn giá 1 buổi (để đối chiếu) | `member_groups.unit_male/unit_female` nếu CLB tự đặt; không thì `monthly_dues.amount` **của chính người đó** ÷ số buổi nhóm trong tháng ≠ cancelled | `money.js: unitPrice` |
| Đối chiếu buổi | đơn giá × số buổi; ÂM khi vắng, DƯƠNG khi đi thêm | `money.js: adjustRows` |
| Số trận từng người | `match_players` join `matches` theo `session_id` | `assign.js: matchStats` |

### 3.1 Sự kiện nào ghi sổ quỹ — bảng tra nhanh

> **Quy tắc một câu: tiền chỉ ghi khi có người thật sự đưa hoặc nhận tiền. Còn lại là tính toán.**

| Sự kiện | Ghi sổ? | Chiều | Hạng mục (`CATS`) | Ngày |
| --- | --- | --- | --- | --- |
| Chốt danh sách tháng | không | | | sinh `monthly_dues` chờ thu |
| Tick thành viên đã đóng quỹ tháng | **có** | in | `dues` | `paid_at` |
| Add khách vào buổi | không | | | sinh công nợ, giá chốt tại buổi |
| Tick khách đã trả | **có** | in | `guest` | ngày buổi |
| Điểm danh Có mặt / Vắng | không | | | nuôi back tiền |
| Chia sân, bấm giờ, ghi trận | không | | | |
| **Chốt buổi** — tiền sân | không | | | đóng băng `session_courts.cost`, không sinh dòng |
| **Chốt buổi** — có sân bán được | **có** | in | `courtSold` | ngày buổi |
| **Chốt buổi** — có sân thuê thêm | **có** | out | `courtExtra` | ngày buổi · chỉ mode `month` |
| **Chốt buổi** — mode `session` | **có** | out | `court` | cả tiền sân buổi đó |
| Ghi tay khoản mua cầu ở Sổ quỹ | **có** | out | `shuttle` | ngày ghi |
| Nhập hoá đơn sân trọn tháng | **có** | out | `court` | `paid_on` |
| Tick đã trả back (đối chiếu, amount ÂM) | **có** | out | `back` | `paid_at`, mặc định ngày 28 |
| Tick đã thu người đi thêm (amount DƯƠNG) | **có** | in | `extra` | `paid_at`, mặc định ngày 28 |
| Chọn "trừ vào quỹ tháng sau" | không | | | cộng dấu vào `monthly_dues.amount` tháng sau |
| Đánh dấu "đi thêm" ở điểm danh | không | | | sinh khoản phải thu ở bảng đối chiếu |
| Ngưng hoạt động, chọn **trả lại tiền** | **có** | out | `back` | ngày bấm · dòng `ref_type='manual'` |
| Ngưng hoạt động, chọn **chỉ ngưng** | không | | | quỹ giữ lại phần buổi chưa đánh |
| Ghi thu / chi tay | **có** | in/out | `withdraw` · `other` · `back` · … | user chọn (xem `MANUAL_CATS`) |

---

## 4. Chỗ state client khác Postgres

State `db` của client dùng shape gọn của prototype. Cài đặt tại `src/contexts/dbmap.js`, test khoá tại `src/__tests__/sync/dbmap.test.js`.

| Trong `db` (client) | Bảng Postgres | Khác biệt cần xử lý |
| --- | --- | --- |
| `attendance[sessionId][memberId] = true \| false \| 'extra' \| 'noshow'` | `attendances` (1 dòng/người) | → enum `present`/`absent`/`extra`/`noshow`; chưa điểm danh = **không có dòng**. `'extra'` = đi thêm (`money.js: isPresent`), `'noshow'` = bùng kèo (0031, 0032) |
| `sessions[].courts[]` (array lồng) | `session_courts` (bảng riêng) | index của array **chính là** `court_index` — thứ tự quyết định slot id `c{ci}t{team}s{seat}` |
| `sessions[].planner` | `sessions.planner` | Cấu hình & danh sách vòng đấu của bộ Lập dây trận dạng JSONB (0033) |
| `roster[month][groupId][memberId] = state` | `group_memberships` | 1 dòng/người/tháng/nhóm |
| `locked[month] = true` | `roster_locks` | |
| `adjustments[]` | `member_adjustments` | `key` = `month:groupId:memberId:kind`, thay cho `back_credits` cũ |
| `members[].fullName` | `club_members.full_name` | Tên đầy đủ trong sổ CLB (0010) |
| `members[].email` | `club_members.email` | Email liên lạc trong sổ CLB (0010) |
| `members[].badges` · `members[].badgeShelf` | `club_members.badges` · `club_members.badge_shelf` | Danh sách huy hiệu đạt được (jsonb) và Kệ 3 huy hiệu danh dự (text[]) (0027) |
| `courts[].mapUrl` | `courts.map_url` | Link Google Maps / Bản đồ vị trí sân (0011) |
| `members[].note` | `club_members.note` | Ghi chú thành viên (0005) |
| `lineups[sessionId][slot] = playerKey` | `session_lineups` | `playerKey` là member id **hoặc** guest id → cần `player_type` |
| `courtGroups[sessionId][playerKey] = courtIdx` | `session_court_groups` | như trên |
| `matches[].playerKeys[4]` | `matches` + `match_players` | 1 trận → 4 dòng, kèm `team` |
| `matches[].videoUrl` · `videoProvider` · `videoThumbnailUrl` | `matches.video_url` · `video_provider` · `video_thumbnail_url` | Video replay trận đấu (0029) |
| `matches[].videoViewsCount` · `videoTimeline` | `matches.video_views_count` · `matches.video_timeline` | Lượt xem và mốc timeline video (0030) |
| `matches[].bountyBroken` | `matches.bounty_broken` | Thông tin tiền thưởng chuỗi thắng bị phá (0028) |
| `matches[].createdBy` | `matches.created_by` | Tài khoản ghi trận (profiles.id). Cột có từ 0001 nhưng app chỉ ghi từ 2026-10 — trận cũ NULL. Tab Trận hiện "X ghi" khi buổi có từ 2 người ghi |
| `liveMatches[]` | `session_live_matches` | Trận NHÁP đang trên sân (bấm "Xếp lên sân"). Hai người ghi sân cùng thấy — màn chia sân hỏi server mỗi `sync.courtPollMs` (`storage.pollSessionSlice`). Ghi tỉ số thì nháp thành trận thật và bị xoá (0069) |
| `matches[].liveId` | `matches.live_id` | Trận nháp sinh ra trận này. Unique: một trận nháp ra đúng một trận thật — máy ghi sau bị chặn, báo "đã được X ghi" (0069) |
| `matches[].setNo` | `matches.set_no` | Ván thứ mấy của kèo (NULL với trận thường). Unique `(challenge_id, set_no)` chặn hai máy ghi trùng một ván (0068) |
| `playing[sessionId][courtIdx] = timestamp` | *(không lưu DB)* | trạng thái đồng hồ |
| `manual[]` | `transactions` **có `ref_type = 'manual'`** | dòng do RPC sinh (`ref_type` khác) client không đụng tới |
| `guestPrices[]` | `guest_price_rules` | thêm `effective_from` |
| `club.linkModes.{code,invite,phone}` | `clubs.allow_code_join / allow_invite / allow_phone_suggest` | |
| `members[].groupIds` | `club_member_groups` | nhóm cố định **gốc**; khác `group_memberships` là danh sách chốt theo tháng |
| `groupMode[sessionId]` | `sessions.group_mode` | |
| `courtMin[sessionId][ci]` | `session_courts.default_minutes` | |
| `manual[].by` | `transactions.payer_name` | tên người ghi |
| `courtBills[].payerId` · `purchases[].payerId` | `payer_member_id` | trỏ về bản ghi thành viên |
| `club.levels` / `db.levels` | `clubs.levels text[]` | thứ tự mảng = thứ tự mạnh dần |
| `guestPrices[{level,nam,nu}]` | `guest_price_rules` | 1 dòng client → 2 dòng DB (nam + nữ); `effective_from` = `clubs.opening_date` |
| `club.avatarUrl` | `clubs.avatar_url` | URL ảnh đại diện / logo CLB (0015) |
| `club.bankQrUrl` | `clubs.bank_qr_url` | URL ảnh QR nhận tiền quỹ CLB (0015) |
| `club.bankAccounts` | `clubs.bank_accounts jsonb` | Danh sách tài khoản ngân hàng CLB (0015) |
| `members[].avatarUrl` | `club_members.avatar_url` | Ảnh đại diện thành viên (0015) |
| `members[].qrUrl` | `club_members.qr_url` | Ảnh QR nhận tiền hoàn (0015) |
| `members[].bankHolder` · `bankNo` · `bankName` | `club_members.bank_holder` · `bank_no` · `bank_name` | Thông tin ngân hàng thành viên (0015) |
| `club.debtBanner` | `clubs.debt_banner` | Kiểu banner nhắc nợ (0019). Danh sách giá trị lặp lại ở `Settings.jsx: DEBT_BANNERS` — đổi một bên là DB trả 23514 |
| `dues[].claimedAt` · `adjustments[].claimedAt` · `sessionGuests[].claimedAt` | cột `claimed_at` của ba bảng | Khác null = thành viên đã khai đã chuyển tiền, chờ duyệt (0018). Duyệt = bật `paid` và GIỮ `claimed_at`; từ chối = đặt lại NULL |
| `members[].bankAccounts` | `club_members.bank_accounts jsonb` | Danh sách tài khoản ngân hàng thành viên (0015) |
| `challenges[]` | `challenges` + `challenge_players` + `challenge_guests` | Kèo đấu: mã kèo, đội A/B, thể thức, trạng thái, sân chỉ định, hạn nhận, `session_id` liên kết buổi chơi (0021). `teamA`/`teamB` trộn id thành viên và id khách — khách ghi xuống `challenge_guests` (0067) |
| `matches[]` | `matches` + `match_players` | Trận đấu: tỷ số từng set, đội thắng, nguồn (session / challenge), delta Elo (0021) |
| `playerRatings` | `player_ratings` | Điểm Elo, độ tin cậy (R1-R5), số trận thắng/thua của từng thành viên (0021) |
| `matchEdits[]` | `match_edits` | Lịch sử audit log sửa điểm trận: lý do sửa, tỷ số cũ/mới, người sửa (0021) |
| `clubCalibration[]` | `club_calibration` | Hệ số hiệu chỉnh chéo giới tính học từ dữ liệu thực tế CLB (0021) |
| `club.hasMemberExtraDiscount` · `club.memberExtraDiscount` | `clubs.has_member_extra_discount` · `clubs.member_extra_discount` | Cấu hình ưu đãi giảm trừ cho hội viên cố định khi đi thêm buổi (0024) |
| `session_courts[].courtLabel` · `schedule_slots[].courtLabel` | `session_courts.court_label` · `schedule_slots.court_label` | Nhãn số sân cụ thể (Sân 1, Sân 2...) của buổi tập và lịch cố định (0025) |
| `challenges[].acceptedPlayers` | `challenges.accepted_players uuid[]` | Mảng danh sách ID thành viên đã bấm nhận kèo đấu (0037) |
| `challenges[].acceptedAt` · `acceptedBy` · `deployedAt` | `challenges.accepted_at` · `accepted_by` · `deployed_at` | Mốc thời gian nhận đủ kèo, người chốt và lúc đưa lên sân (0046) |
| `challenges[].stakeText` | `challenges.stake_text text` | Giao kèo đời thật tự gõ (tối đa 120 ký tự), thuần trang trí (0048) |
| `challenges[].predictionsEnabled` · `predictionsLocked` | `challenges.predictions_enabled` · `predictions_locked` | Cờ đóng/mở cổng dự đoán bằng Điểm Mùa (0041) |
| `challenges[].status` | `challenges.status` | Bỏ trạng thái `oncourt` (0043): "đang đánh" suy từ số hiệp đã ghi, không lưu vào status |
| `challengePredictions` (RPC-only, không nạp state `db`) | `challenge_predictions` | Phiếu cược Điểm Mùa: đặt cược, huỷ cược, quyết toán qua RPC (`place_challenge_prediction`, `cancel_challenge_prediction`, `settle_challenge_predictions`). CỐ Ý KHÔNG CÓ trong `dbmap.TABLES` để tránh lỗi 42501 (0041, 0042, 0047, 0064) |
| `push_subscriptions` (Quản lý riêng, không nạp state `db`) | `push_subscriptions` | Token Web Push (VAPID endpoint, p256dh, auth) cho thiết bị PWA/Mobile (0049, 0050) |
| `sessions[].rsvpInvitedAt` | `sessions.rsvp_invited_at` | Mốc thời gian gửi lời mời điểm danh RSVP 1 chạm, chống spam khi mở lại buổi (0051) |
| `club.seasons` | `clubs.seasons jsonb` | Cấu hình danh sách các mùa giải CLB, mùa active và snapshot bục vinh quang (0055). Mùa đã chốt mang `frozenAt` + `frozenStats` (0073) |
| `seasonStandings[seasonId]` (nạp riêng từng mùa, không qua `diff()`) | `season_standings` | Bảng chốt mùa đã đóng: mỗi người một dòng, `data` = dòng BXH lúc chốt. Chỉ đọc; ghi qua RPC `season_freeze` cùng giao dịch với `clubs.seasons`. `reload` giữ nguyên phần đã nạp (0073) |
| `groups[].sortOrder` | `member_groups.sort_order int` | Thứ tự sắp xếp hiển thị tùy biến của nhóm (0056) |
| `groups[].hasCustomPricing` | `member_groups.has_custom_pricing bool` | Nhóm áp dụng mức thu riêng hay theo biểu phí chung CLB (0062) |
| `members[].badgeShelf` | `club_members.badge_shelf text[]` | Kệ tối đa 3 huy hiệu danh dự hiển thị trên profile (0027, 0053: ràng buộc CHECK max 3 & trigger guard) |
| `members[].signature` | `club_members.signature text` | Câu châm ngôn cá nhân của thành viên, tự sửa được (0053) |
| `members[].birthday` | `club_members.birthday date` | Ngày sinh (NULL = chưa khai), tự sửa được. Khai ở form đăng ký → `profiles.birthday` → chép sang khi được duyệt vào CLB. Không ghi ngược trong đường sync (0115) |
| `event_wishes` (DB-only, không nạp state `db`) | `event_wishes` | Lời chúc theo dịp/năm. Đọc/ghi thẳng qua `appActions`: `sendWish` (upsert), `loadWishes`, `loadMyWish`. Chỉ người nhận + người gửi đọc được (0116) |
| `notifications[]` | `notifications` | Thông báo cá nhân từng thành viên: mã CLB, memberId nhận, loại, payload (chỉ lưu ID/số), refType/refId, readAt, createdAt (0038) |
| `activity_events` (DB-only, không nạp state `db`) | `activity_events` | Bảng tin hoạt động toàn CLB: mã CLB, actorId, loại sự kiện, payload (chỉ lưu ID/số), refType/refId, createdAt. Tải lazy-load phân trang trên UI (0038) |
| `tournaments_*` (16 bảng giải đấu, nạp độc lập) | 16 bảng `tournament_*` | Phân hệ Giải đấu nạp riêng theo trang và ghi qua RPC nguyên tử (`advance.js`, `tournamentActions.js`), CỐ Ý KHÔNG đi qua `diff()` và state `db` chung (0057..0063) |
| Thư viện bài tập (nạp độc lập) | `library_posts` · `library_marks` | Trang Thư viện / Đọc bài tự nạp (`loadLibrary`, `loadLibraryPost`), ghi qua `libraryActions.js`. KHÔNG vào `TABLES` / `diff()`: `libPostRow` cố ý bỏ `view_count` / `pinned_at` để lần sửa bài không đè lượt xem (0066) |

---

## 5. Danh sách Migration (`supabase/migrations/`)

| File | Nội dung |
| --- | --- |
| `0001_init.sql` | Schema nền đầy đủ: profiles, clubs, members, sessions, money, RLS policies và core RPCs. |
| `0002_default_group_and_multigroup.sql` | Hỗ trợ cấu hình `multi_group` và chuẩn hóa nhóm thành viên. |
| `0003_session_charge_member.sql` | Ghi nhận trừ nợ buổi tập trực tiếp cho thành viên. |
| `0004_fix_member_delete_policy.sql` | Vá chính sách bảo vệ khi xóa thành viên. |
| `0005_add_member_note.sql` | Thêm cột `note` vào `club_members`. |
| `0006_simplify_roles.sql` | Tinh gọn 3 vai trò người dùng (`owner`, `treasurer`, `member`). |
| `0007_delete_club.sql` | Hỗ trợ tính năng xoá CLB an toàn kèm dọn dẹp các ràng buộc liên quan. |
| `0008_no_default_group.sql` | **Chỉ còn một lệnh dọn**: `DROP` bản `create_club` 7 tham số. Mục đích gốc (bỏ sinh nhóm mặc định) đã nằm trong `create_club` của 0011; để lại bản 7 tham số là có hai overload và PostgREST không chọn nổi hàm nào. |
| `0009_profile_merge.sql` | Tách biệt hồ sơ tài khoản và hồ sơ CLB, duyệt ghép có chọn lọc trường, thêm `monthly_dues.paid_amount`. |
| `0010_member_email.sql` | Bổ sung `email` & `full_name` cho `club_members`, policy `cm_update_self_name` + trigger guard cho thành viên tự đổi tên, đăng ký bằng email tự sinh username. |
| `0011_level_history.sql` | Bảng `member_levels` lưu lịch sử mốc trình độ nhiều lần đổi, `create_club` nhận thang trình độ `p_levels`, dọn RPC chết. |
| `0012_court_map_url.sql` | Thêm cột `map_url` cho bảng `courts` lưu link Google Maps / bản đồ vị trí sân. |
| `0013_find_member_candidate.sql` | RPC `find_member_candidate(club, email)`: tra MỘT tài khoản theo email CHÍNH XÁC để ghép vào bản ghi thành viên. Chỉ trả `id` + tên hiển thị, gác `has_club_perm(club,'members')`. Cố ý không tìm gần đúng — bản `search_users_for_club` cũ (0006, đã xoá ở 0011) cho `ILIKE '%q%'` và query rỗng trả 50 profile đầu của toàn app. |
| `0014_guest_notes_and_levels.sql` | Thêm cột `note` cho bảng `guests`, chuẩn hoá 10 bậc trình độ mặc định của CLB (`Y`, `Y+`, `TBY-`, `TBY`, `TBY+`, `TB-`, `TB`, `TB+`, `TBK`, `Khá`). |
| `0015_avatar_and_bank_info.sql` | Avatar + thông tin ngân hàng / QR cho `clubs`, `profiles`, `club_members`. Cập nhật `approve_join_request` nhận thêm trường `avatarUrl`, `qrUrl`, `bankHolder`, `bankNo`, `bankName`, `bankAccounts` khi ghép tài khoản. |
| `0016_storage_bucket.sql` | Tạo public bucket `club-assets` (Supabase Storage, 2MB/file, image only). RLS: public read, authenticated upload + update. |
| `0017_storage_owner_policy.sql` | Siết quyền ghi bucket `club-assets`: UPDATE/DELETE chỉ cho `owner = auth.uid()` thay vì mọi tài khoản đã đăng nhập. Client bỏ `upsert`. |
| `0018_payment_claims.sql` | Thành viên tự khai đã chuyển tiền: cột `claimed_at` cho `monthly_dues` · `member_adjustments` · `session_guests`, kèm RPC `claim_payments`. **Không có bảng mới** — ba bảng đã tự giữ cờ `paid` của mình. |
| `0019_debt_banner_style.sql` | `clubs.debt_banner` (`slim` · `alert` · `bar` · `off`) — kiểu banner nhắc công nợ hiện cho THÀNH VIÊN ở Trang chủ. Cài đặt của CLB, áp cho mọi thành viên. Cả ba kiểu mở cùng một popup chi tiết. |
| `0020_sync_default_levels.sql` | Chuẩn hoá và đồng bộ thang 10 bậc trình độ mặc định của CLB cho các hàm RPC tạo CLB và thành viên. |
| `0021_challenge_and_rating.sql` | Hệ thống Kèo đấu (`challenges`, `challenge_players`), Kết quả trận (`matches`, `match_players`), Xếp hạng Elo (`player_ratings`), Audit log sửa điểm (`match_edits`), Hiệu chỉnh chéo giới (`club_calibration`) và RLS policies. |
| `0022_fix_rating_rls.sql` | Vá chính sách RLS cho phân hệ rating/challenge: cấp quyền đọc cho mọi thành viên CLB và siết quyền cập nhật/sửa trận. |
| `0023_drop_shuttle.sql` | Gỡ bỏ hoàn toàn module Kho cầu và Tầng B (giá thành từng buổi). Xoá 4 bảng `shuttle_*` / `stock_checks`, dọn các cột `cost_*` trong `sessions` và `quota` trong `member_groups`. Tiền mua cầu ghi trực tiếp ở Sổ quỹ. |
| `0024_member_extra_discount.sql` | Bổ sung cột `has_member_extra_discount` và `member_extra_discount` cho bảng `clubs` để hỗ trợ giảm trừ giá cho hội viên cố định khi đi thêm buổi. |
| `0025_court_label.sql` | Bổ sung cột `court_label` cho `session_courts` và `schedule_slots` để gán nhãn/số sân chi tiết (ví dụ: 'Sân 19', 'Sân 20'). |
| `0026_pending_requests_avatar_and_bank.sql` | Cập nhật RPC `club_pending_requests` trả về thêm `avatar_url`, `qr_url`, `bank_holder`, `bank_no`, `bank_name`, `bank_accounts` từ `profiles` — giúp chủ CLB thấy đầy đủ hồ sơ người xin vào khi duyệt (0015 đã thêm cột nhưng RPC chưa cập nhật). |
| `0027_badges_and_shelf.sql` | Bổ sung cột `badges` (jsonb default '[]'::jsonb) và `badge_shelf` (text[] default '{}') cho bảng `club_members` để lưu huy hiệu và kệ 3 huy hiệu danh dự hiển thị trên profile. |
| `0028_add_bounty_broken_to_matches.sql` | Bổ sung cột `bounty_broken` (jsonb) vào bảng `matches` để ghi nhận tiền thưởng săn chuỗi thắng bị phá vỡ. |
| `0029_add_match_video.sql` | Bổ sung `video_url`, `video_provider` và `video_thumbnail_url` vào bảng `matches` để hỗ trợ video replay trận đấu. |
| `0030_add_match_video_views.sql` | Bổ sung cột `video_views_count` (integer default 0) và `video_timeline` (jsonb default '[]'::jsonb) vào bảng `matches` để theo dõi lượt xem và các mốc thời gian nổi bật của video. |
| `0031_attendance_noshow.sql` | Mở rộng check constraint `attendance_state` enum cho bảng `attendances` thành `('present', 'absent', 'extra', 'noshow')` để ghi nhận tình trạng đăng ký nhưng bùng kèo không đến. |
| `0032_drop_registered_attend_state.sql` | Dọn dẹp bỏ trạng thái `registered_attend` khỏi check constraint của enum `attendance_state`. |
| `0033_add_session_planner.sql` | Bổ sung cột `planner` (jsonb default '{}'::jsonb) cho bảng `sessions` lưu trữ cấu hình vòng đấu, danh sách trận xếp trước theo vòng của bộ Lập dây trận. |
| `0034_increment_match_video_views.sql` | RPC function `increment_match_video_views(p_match_id, p_club_id)` tăng số lượt xem video trận đấu an toàn phía server. |
| `0035_attach_match_video.sql` | RPC function `attach_match_video(p_match_id, p_club_id, p_video_url, p_video_provider, p_video_thumbnail_url, p_video_timeline)` cập nhật thông tin video replay cho trận đấu. |
| `0036_allow_member_self_avatar.sql` | Bổ sung `avatar_url` vào trigger guard `guard_member_self_update`, cho phép thành viên tự cập nhật avatar mà không cần quyền quản lý `members`. |
| `0037_challenge_accepted_players.sql` | Bổ sung cột `accepted_players uuid[]` cho bảng `challenges` để theo dõi danh sách thành viên đã bấm nhận kèo đấu; nới RLS update cho thành viên tham gia nhận kèo. |
| `0038_notifications_and_activity.sql` | Tạo bảng `activity_events` (dòng thời gian sự kiện toàn CLB) và bảng `notifications` (hộp thư thông báo cá nhân của từng thành viên); thiết lập indexes và các chính sách RLS bảo vệ chặt chẽ (`actor_id = auth_member_id() OR NULL`, `member_id = auth_member_id()`). |
| `0039_member_self_attendance.sql` | Cập nhật RLS policies cho bảng `attendances` cho phép thành viên tự thêm/sửa/xóa dòng điểm danh của chính mình khi buổi chưa chốt (`status != 'closed'`); tạo hàm RPC `member_self_checkin(p_session_id, p_status)` hỗ trợ tự điểm danh 1 chạm an toàn. |
| `0040_member_adjustments_settled_sessions.sql` | Bổ sung cột `settled_sessions uuid[] NOT NULL DEFAULT '{}'` cho bảng `member_adjustments` để hỗ trợ thu / hoàn tiền và hoàn tác độc lập theo từng buổi lẻ cho hội viên cố định (`absent_back` và `extra_session`). |
| `0041_challenge_predictions.sql` | Tạo bảng `challenge_predictions` (dự đoán kèo bằng Điểm Mùa - SP); bổ sung cờ `predictions_enabled` và `predictions_locked` cho `challenges`; RPC hủy và quyết toán cược. |
| `0042_challenge_predictions_rpc.sql` | Sửa lỗi P0 42501: chuyển toàn bộ thao tác đặt/hủy cược sang RPC `place_challenge_prediction` với `ON CONFLICT DO UPDATE`; siết trần cược 1..3; RLS đọc theo CLB `is_club_member`. |
| `0043_drop_challenge_oncourt.sql` | Gỡ trạng thái 'oncourt' khỏi máy trạng thái của Kèo: "đang đánh" suy từ số hiệp đã ghi (`getChallengeSeriesProgress`), tránh kẹt kèo và khóa cổng cược vĩnh viễn. |
| `0044_undo_wrong_challenge_expiry.sql` | Hoàn tác các kèo bị đánh dấu 'expired' nhầm khi buổi chơi bị chốt sổ hoặc hủy; tách rõ hết hạn nhận kèo vs mồ côi buổi chơi. |
| `0045_drop_dead_rating_objects.sql` | Dọn dẹp cột chết `player_ratings.rating_deviation` (hằng số 350) và bảng chết `public.player_rating_context`. |
| `0046_challenge_accept_deploy_timestamps.sql` | Bổ sung mốc thời gian thật cho vòng đời kèo: `accepted_at` (lúc nhận đủ), `accepted_by` (người chốt nhát cuối), `deployed_at` (lúc lên sân). |
| `0047_prediction_free_stake.sql` | Mở mức cược dự đoán từ 3 nấc cố định sang nhập tự do trong khoảng 1..100 SP; cập nhật guard trong `place_challenge_prediction`. |
| `0048_challenge_stake_text.sql` | Bổ sung cột `stake_text text` (tối đa 120 ký tự) cho bảng `challenges` lưu giao kèo đời thật tự gõ (vd: "Thua mua 2 chai nước"), thuần trang trí. |
| `0049_push_subscriptions.sql` | Tạo bảng `push_subscriptions` lưu Web Push token (VAPID endpoint, p256dh, auth) cho PWA iOS/Android/Desktop, RLS theo tài khoản. |
| `0050_grant_service_role.sql` | Cấp quyền tối thiểu cho vai `service_role` (schema `public`, `club_members` SELECT, `push_subscriptions` SELECT/DELETE) để Edge Function `push-send` hoạt động. |
| `0051_session_rsvp_invited_at.sql` | Bổ sung cột `rsvp_invited_at timestamptz` cho bảng `sessions` lưu mốc đã gửi lời mời điểm danh 1 chạm, chống spam khi đóng/mở lại buổi. |
| `0052_challenge_insert_policy_for_players.sql` | Nới policy `challenges_ins` cho phép đấu thủ trong kèo thực hiện UPSERT (nhận kèo, giao kèo) mà không bị RLS chặn vì thiếu quyền `assign`. |
| `0053_member_self_shelf_and_signature.sql` | Cập nhật trigger `guard_member_self_update` cho phép thành viên tự sửa `badge_shelf` và `signature`; bổ sung ràng buộc CHECK `badge_shelf` tối đa 3 huy hiệu. |
| `0054_member_self_upsert_policy.sql` | Bổ sung function `is_my_member_row` và nới `cm_write` policy cho phép câu lệnh UPSERT của thành viên tự cập nhật thông tin hồ sơ của chính mình. |
| `0055_add_club_seasons.sql` | Thêm cột `seasons jsonb NOT NULL DEFAULT '[]'` vào bảng `clubs` lưu trữ danh sách các mùa giải CLB và snapshot bục vinh quang. |
| `0056_member_groups_sort_order.sql` | Bổ sung cột `sort_order int NOT NULL DEFAULT 0` và `created_at` cho bảng `member_groups` để hỗ trợ sắp xếp thứ tự hiển thị nhóm tùy biến. |
| `0057_tournaments.sql` | Migration nền tảng cho Module Giải đấu: tạo 14 bảng `tournament_*` (giải, nội dung, giai đoạn, liên kết nhánh, đăng ký, đội, trận, set đấu, giải thưởng, dự trù chi) và core RPCs. |
| `0058_tournament_round_robin.sql` | Bổ sung thể thức Vòng tròn (Round Robin) cho giải đấu: sinh bảng, thuật toán ghép cặp vòng tròn, RPC `tournament_generate_stage` nhánh vòng tròn. |
| `0059_tournament_guests_canvas_notify.sql` | Bổ sung bảng `tournament_guests` cho khách ngoài tham gia giải mở rộng; trigger thông báo trận đấu sắp lên sân; lưu trữ tọa độ Canvas. |
| `0060_tournament_templates.sql` | Bổ sung bảng `tournament_templates` lưu trữ các mẫu cấu trúc thể thức giải đấu đồ thị (`ko`, `rr`, `rr_ko`, `custom`). |
| `0061_tournament_free_scores.sql` | Bỏ ràng buộc điểm cứng trong giải đấu: cho phép nhập điểm tự do (0..99) và linh hoạt số set qua `tournament_valid_sets`. |
| `0062_member_groups_has_custom_pricing.sql` | Thêm cột `has_custom_pricing boolean NOT NULL DEFAULT false` vào bảng `member_groups` (false = áp dụng biểu phí CLB, true = mức thu riêng của nhóm). |
| `0063_tournament_swiss_double.sql` | Mở rộng thể thức giải đấu: Hệ Thụy Sĩ (`swiss`) sinh vòng dần qua RPC `tournament_add_swiss_round`; Nhánh thắng/nhánh thua (`double elimination`) kèm cơ chế chung kết tổng 2 (GF2). |
| `0064_prediction_stake_cap_10.sql` | Hạ trần một phiếu cược trong `place_challenge_prediction` từ 100 xuống 10 SP (≤ một trận thắng). Cố ý giữ CHECK bảng 1..100 vì còn phiếu chờ 20/30/50 đặt theo luật cũ. |
| `0066_library.sql` | Thư viện bài tập: bảng `library_posts` (bài + `videos jsonb` theo giây, `shelf` là tên gõ tay, ẩn bài = `status 'archived'`) và `library_marks` (mỗi người × mỗi bài: `viewed_at`, `saved`). Ai trong CLB cũng đăng; tác giả hoặc chủ CLB sửa / ẩn. `view_count` và `pinned_at` không cấp quyền ghi cho client — chỉ RPC `library_view` (mỗi người tính 1 lần, tác giả không tính), `library_save`, `library_pin` (chủ CLB, mỗi lúc 1 bài). Chỉ chủ CLB đọc được ai đã xem. |
| `0067_challenge_guests.sql` | Khách giao lưu đánh kèo: bảng `challenge_guests` (kèo × khách × đội), tách khỏi `challenge_players` vì đồng bộ upsert theo `(challenge_id, member_id)` không ghi được dòng `member_id` NULL. Chỉ người tạo kèo / cờ `assign` ghi; khách phải cùng CLB với kèo. Không đổi Elo/điểm mùa — trận vẫn lưu khách bằng `match_players.player_type = guest`. |
| `0068_match_challenge_set_no.sql` | Chặn ghi trùng ván kèo khi hai người cùng ghi sân: cột `matches.set_no` (ván thứ mấy của kèo, đánh số lại cho trận kèo cũ theo `ended_at`) + unique index `uq_matches_challenge_set (challenge_id, set_no)`. Máy chưa nạp ván mới luôn tính ra số ván đã có → 23505 → app nạp lại. Dòng `set_no` NULL (app cũ trong cache) không bị ràng buộc. Kiểm: `supabase/manual/0068_match_challenge_set_no_check.sql`. |
| `0069_session_live_matches.sql` | Trận nháp trên sân cho hai người cùng ghi sân: bảng `session_live_matches` (đọc: cả CLB; ghi: cờ `assign`, buổi phải cùng CLB) thay localStorage từng máy, và cột `matches.live_id` + unique index `uq_matches_live_id` — một trận nháp ra đúng một trận thật. Nháp ở bảng riêng để Elo / điểm mùa / thống kê không phải lọc dòng chưa có thắng thua. Kiểm: `supabase/manual/0069_session_live_matches_check.sql`. |
| `0070_audit_log.sql` | Lịch sử thay đổi để backtest / truy vết: bảng `audit_log` + trigger `audit_row()` (AFTER INSERT/UPDATE, BEFORE DELETE) trên `matches` · `match_players` · `player_ratings` · `club_calibration` · `challenges` · `challenge_players` · `challenge_guests` · `challenge_predictions` · `member_levels`, và chỉ các cột ảnh hưởng điểm của `clubs` (seasons, levels) · `club_members` · `guests` · `sessions` · `session_guests`. Sửa chỉ ghi cột đổi; lỗi ghi lịch sử chỉ cảnh báo, không chặn dòng gốc. Chỉ chủ CLB (cờ `settings`) đọc; không ai ghi tay. Kèm: bỏ khoá ngoại CASCADE của `match_edits.match_id` để nhật ký huỷ trận không bị xoá theo trận. Không có màn hình — xem `docs/BACKTEST.md` §7.1. Kiểm: `supabase/manual/0070_audit_log_check.sql`. |
| `0071_member_start_level.sql` | `club_members.start_level` (NULL mặc định — không đổi số nào): trình độ dùng làm Elo xuất phát, để đổi trình vì tiến bộ không viết lại các trận cũ. Bộ ghi lịch sử 0070 chép thêm cột này. Chạy TRƯỚC khi deploy (app có đường lùi bỏ cột khi DB chưa có, nhưng khi đó tiến bộ không được lưu). Kiểm: `supabase/manual/0071_member_start_level_check.sql`. |
| `0072_live_match_auto_clear.sql` | Trigger `matches_clear_live` (AFTER INSERT / UPDATE OF `live_id` trên `matches`, SECURITY DEFINER): chèn trận mang `live_id` là xoá trận nháp đó CÙNG giao dịch, chỉ nháp cùng buổi. Lý do: lệnh xoá nháp của app đứng cuối hàng đồng bộ, bị cắt ngang (khoá màn hình, tải lại, mất mạng) là trận đã ghi nằm lại trên sân. Kèm dọn một lần nháp đã có kết quả (cùng mã, hoặc đúng những người đó có trận cùng buổi ghi sau lúc xếp — như `assign.js: isLiveDone`). Không đụng Elo / điểm. Kiểm: `supabase/manual/0072_live_match_auto_clear_check.sql`. |
| `0073_season_standings.sql` | Chốt cứng bảng xếp hạng mùa đã đóng: bảng `season_standings` (club, season_id, member_id, rank, points, `data` jsonb = dòng BXH kèm sổ điểm và Elo lúc chốt), chỉ đọc cho thành viên CLB, không ai ghi thẳng. RPC `season_freeze` (cờ `settings`): chèn bảng chốt VÀ ghi `clubs.seasons` trong một giao dịch, chặn chốt lần hai / mùa chưa đóng / người ngoài CLB. Bộ ghi lịch sử 0070 chép bảng này. Không đổi Elo / điểm. Kiểm: `supabase/manual/0073_season_standings_check.sql`. |
| `0074_games.sql` | Mini-game trong CLB (`docs/GAMES.md`): `game_rooms` (mã mời 6 ký tự, trạng thái chờ / chơi / xong / bỏ, `next_room` cho Chơi lại), `game_room_players` (ghế, rời = `left_at`), `game_moves` (log nước, PK `room_id + seq`). Cả CLB đọc; client không ghi thẳng — chỉ RPC `game_create` · `game_join` · `game_leave` (giữa ván = đầu hàng) · `game_start` · `game_move` · `game_finish` (Caro: server tự chấm lại từ log bằng `game_caro_result`, bỏ qua kết quả client gửi) · `game_ping` (nhịp, ghi `seen_at`) · `game_claim` (đối thủ mất nhịp quá 120 giây → xử thắng, đo bằng giờ server). Bật realtime cho 3 bảng. Không đụng Elo / điểm mùa / sổ quỹ. Kiểm: `supabase/manual/0074_games_check.sql`. |
| `0075_games_results.sql` | Server chấm thêm Ô ăn quan + Cờ gánh (`docs/GAMES.md` §5.1): `game_oanquan_result` · `game_coganh_result` dựng lại log `game_moves` theo luật JS, bỏ nước sai, trả `{winners, draw}` hoặc NULL; REVOKE khỏi client. `game_finish` thay bản mới: tra động `game_<id>_result(uuid)` — có thì bỏ qua kết quả client, chưa xong ván → `notOver`; chưa có thì nhận kết quả client (kiểm hình dạng). Chỉ thêm / thay hàm, không đổi bảng. Chạy sau 0074. Kiểm: `supabase/manual/0075_games_results_check.sql` (ván mẫu dùng chung với test JS). |
| `0076_games_colat.sql` | Server chấm Cờ lật (`docs/GAMES.md` §12): `game_colat_flips` (ô bị lật khi đặt một quân, đi theo hàng / cột nên không tràn mép) · `game_colat_result` (dựng lại log, bỏ nước sai, tự mất lượt, trả `{winners, draw, scores}`). REVOKE khỏi client. Chỉ thêm hàm — `game_finish` (0075) tự tìm ra, không phải sửa. Chạy sau 0075. Kiểm: `supabase/manual/0076_games_colat_check.sql`. |
| `0077_games_chamo.sql` | Server chấm Chấm ô (`docs/GAMES.md` §12): `game_chamo_result` (dựng lại log, bỏ nước sai, khép ô thì đi tiếp, trả `{winners, draw, scores}`). REVOKE khỏi client. Chỉ thêm hàm. Chạy sau 0075. Kiểm: `supabase/manual/0077_games_chamo_check.sql`. |
| `0078_games_tienlen.sql` | Tiến lên, game có bài úp (`docs/GAMES.md` §5.2, §12): bảng `game_hands` (bài chia từng ghế, RLS chỉ chủ bài đọc, client không ghi) · `game_tienlen_combo` / `_beats` / `_run` / `_check` / `_result` / `_deal` (REVOKE khỏi client). Viết lại `game_start` (gọi `game_<id>_deal` nếu có), `game_move` (khoá phòng, gọi `game_<id>_check` nếu có — nước sai bị từ chối, không vào log), `game_leave` / `game_claim` (ván còn ≥ 2 người thì ghi nước `{out: true}` cho người rời). Game cũ chạy y như trước. Chạy sau 0075. Kiểm: `supabase/manual/0078_games_tienlen_check.sql`. |
| `0079_games_cangua.sql` | Cờ cá ngựa (`docs/GAMES.md` §5.2, §12): `game_cangua_fill` — server đổ xúc xắc cho nước `{roll: true}` (ghi kèm `dice` 1..6), chặn client tự ghi `{out}`. REVOKE khỏi client. Chỉ thêm hàm. Chạy sau 0078. |
| `0080_games_bantau.sql` | Bắn tàu (`docs/GAMES.md` §5.2, §12): `game_bantau_fill` (xếp tàu → cất 17 ô vào `game_hands`, log `{placed: true}`; bắn → kiểm lượt / ô cũ, ghi `{fire, hit, sunk?}`) · `game_bantau_fleet_ok` · `game_bantau_result` (trúng đủ 17 ô thắng). REVOKE khỏi client. Chỉ thêm hàm. Chạy sau 0078. |
| `0081_games_domino.sql` | Domino (`docs/GAMES.md` §5.2, §12): `game_domino_deal` (7 quân mỗi ghế, nọc ở ghế -1, ghi nước `{deal}`) · `game_domino_run` (dựng lại ván, kiểm nước) · `game_domino_fill` (từ chối nước sai; bốc = chuyển quân ngẫu nhiên từ nọc vào tay, log chỉ `{draw: true}`) · `game_domino_result` (điểm theo nút còn lại). REVOKE khỏi client. Chỉ thêm hàm. Chạy sau 0078. |
| `0082_games_baibip.sql` | Bài bịp (`docs/GAMES.md` §5.2, §12): `game_baibip_deal` / `_round` (5 lá mỗi người, lá chủ, dây nổ từng bom ở ghế -1) · `game_baibip_run` (dựng lại ván, kiểm nước) · `game_baibip_fill` (đánh → bớt lá khỏi tay, cất lá úp ở ghế -2, log chỉ `{play: số lá}`; tố → lật lá; cắt dây → `{cut, boom}`, chia ván mới) · `game_baibip_result`. Đồng hồ lượt: `{timeout}` → server tự đi thay khi `now()` quá hạn. `DROP FUNCTION IF EXISTS game_baibip_run` trước khi tạo lại (đổi cột trả về; chỉ xoá hàm, không đụng data). REVOKE khỏi client. Chỉ thêm hàm. Chạy sau 0078. |
| `0083_games_noitu.sql` | Nối từ (`docs/GAMES.md` §12): `game_noitu_deal` (xáo thứ tự lượt) · `game_noitu_run` / `_check` (kiểm từ, phiếu duyệt, hết giờ theo `now()` của server — báo sớm là `games.err.notYet`) · `game_noitu_result`. REVOKE khỏi client. Chỉ thêm hàm. Chạy sau 0078. |
| `0084_games_masoi.sql` | Ma sói (`docs/GAMES.md` §5.2, §12): server làm quản trò — `game_masoi_deal` (xáo vai theo `game_masoi_table`, vai + dữ kiện riêng ở ghế ≥ 0, vai cả bàn ở ghế -1, lựa chọn đêm ở -2, trí nhớ ván ở -3) · `game_masoi_run` (dựng lại phần công khai, kiểm nước) · `game_masoi_fill` (lựa chọn đêm → log chỉ `{night: true}`; `{next}` → tính ai chết, lộ vai nào, Thợ săn, ai thắng) · `game_masoi_after` · `game_masoi_result`. REVOKE khỏi client. Chỉ thêm hàm. Chạy sau 0078. |
| `0085_games_claim.sql` | Mất kết nối chỉ xử người ván đang chờ: `game_claim(p_room, p_seats int[])` thay bản một tham số — chỉ xử ghế được nêu, ván phải đứng yên ≥ 120 giây (`docs/GAMES.md` §5.1b). Không đụng bảng. Kiểm: `supabase/manual/0085_games_claim_check.sql`. |
| `0086_games_masoi_wolfbite.sql` | Ma sói: Sói được cắn Sói; nguyền chỉ lên người không phải Sói. Chỉ thay hàm. Kiểm: `0086_games_masoi_wolfbite_check.sql`. |
| `0087_games_masoi_roles.sql` | Ma sói: chủ phòng tự chọn bộ vai (`options.roles`) — `game_masoi_deck`, chia / quản trò dùng bộ vai đó. Chỉ thay hàm. Kiểm: `0087_games_masoi_roles_check.sql`. |
| `0088_games_caro_classic.sql` | Caro: `game_create` nhận cỡ bàn 3–25 (bàn X-O 3 × 3). Chỉ thay hàm. |
| `0089_games_covay.sql` | Cờ vây 9 / 13 / 19: `game_covay_result` (server dựng lại ván, chấm vùng + komi). Chỉ thêm hàm. Kiểm: `0089_games_covay_check.sql`. |
| `0090_games_phom.sql` | Phỏm (`docs/GAMES.md` §5.2, §12): `game_phom_deal` / `_fill` / `_result` + hàm phụ. Bài ở `game_hands`, nọc ghế -1. Chỉ thêm hàm. Kiểm: `0090_games_phom_check.sql`. |
| `0091_games_board.sql` | Bảng xếp hạng game: `game_board(p_club, p_month)` (SECURITY INVOKER, chỉ đọc) — cộng dồn ván / thắng / hoà / thua / điểm theo game × thành viên, tháng theo giờ VN. Không bảng mới. Kiểm: `0091_games_board_check.sql`. |
| `0092_games_bacay.sql` | Ba cây (bộ 36 lá A…9): `game_bacay_deal` / `_fill` / `_result` / `_score`. Chỉ thêm hàm. Kiểm: `0092_games_bacay_check.sql`. |
| `0093_games_coins.sql` | Xu ảo (`docs/GAMES.md` §4b): bảng `game_coins` (sổ xu, client chỉ đọc) · `game_stake` · `game_coin_balance` · `game_wallets` · 4 trigger trên `game_rooms` / `game_room_players` (chặn mức cược lạ, chặn ví thiếu, trả xu khi ván xong). Không sửa RPC nào. Không dính tiền thật / Elo / điểm mùa. Kiểm: `0093_games_coins_check.sql`. |
| `0094_games_tienlen_bac.sql` | Tiến lên miền Bắc (`docs/GAMES.md` §12): `game_tienlen_bac_combo` / `_bac_beats` / `_bac_thoi` + thay `game_tienlen_run` và `game_tienlen_deal` (đọc `options.variant`; miền Bắc không tới trắng, có chốt). Chỉ thay hàm, không đụng bảng / data. Chạy sau 0078. |
| `0095_games_coup.sql` | Cờ úp: `game_coup_deal` (xáo quân úp mỗi bên vào ô xuất phát, mặt thật ở ghế -1) · `game_coup_fill` (điền `flip` / `took` theo ô) · `_check`. Server chưa kiểm luật đi. REVOKE khỏi client. Chỉ thêm hàm. Chạy sau 0078. |
| `0096_games_baucua.sql` | Bầu cua: `game_baucua_deal` · `_run` / `_check` (đặt + chốt, giờ đặt theo `now()`) · `game_baucua_fill` (lắc 3 hột) · `_result`. REVOKE khỏi client. Chỉ thêm hàm. Chạy sau 0078. |
| `0097_games_loto.sql` | Lô tô: `game_loto_deal` (phát tờ ngẫu nhiên, công khai) · `_run` / `_check` (nhịp xướng theo `now()`, kiểm Kinh) · `game_loto_fill` (bốc số chưa xướng) · `_result`. REVOKE khỏi client. Chỉ thêm hàm. Chạy sau 0078. |
| `0098_games_xidach.sql` | Xì dách: điểm / loại bài / so bài (`_points`, `_kind`, `_pay`, `_show`) · `game_xidach_round` (chia ván, nọc ở ghế -1) · `_deal` · `_run` / `_check` (dằn đủ tuổi, hết giờ) · `game_xidach_fill` (rút, đi thay khi hết giờ, lật bài cả bàn) · `_result`. REVOKE khỏi client. Chỉ thêm hàm. Chạy sau 0078. |
| `0099_games_noitu_dict.sql` | Nối từ có từ điển: bảng `game_words_vi` (`word` PK, `head` = âm tiết đầu, index; RLS bật, không policy — chỉ hàm server đọc) · thay `game_noitu_run` (tuỳ chọn `dict` / `cut` / `flip` / `repeat`) · thêm `game_noitu_fill` (ghi kèm `ok` khi từ có trong từ điển). Phòng cũ chạy y như 0083. Chạy sau 0083. |
| `0100_games_words_vi.sql` | Dữ liệu từ điển Nối từ: ~48 nghìn từ 2 âm tiết (UTS_Dictionary, Apache-2.0). Chỉ INSERT … ON CONFLICT DO NOTHING — chạy lại được. Chạy sau 0099. |
| `0110_games_season_points.sql` | Cược **điểm mùa** trong mini-game (`docs/GAMES.md` §4c): bảng sổ `game_season_points` (mỗi người mỗi phòng một dòng, cả CLB đọc, client không ghi) · `game_sp(options)` · trigger `game_rooms_sp_guard` (BEFORE INSERT / UPDATE OF options: `options.sp` 1..20, đúng danh sách game, không cược xu cùng lúc) · `game_rooms_sp_settle` (phòng playing → finished: người thua −sp, người thắng chia đều hũ). Server không biết số dư điểm mùa — máy khách chặn. `season.js` đọc sổ này như phiếu cược kèo. Không sửa RPC nào. Chạy sau 0109. |
| `0111_games_one_room.sql` | Mỗi người chỉ ngồi **một** phòng chưa xong: trigger `game_players_one_room` (BEFORE INSERT / UPDATE OF left_at trên `game_room_players`). Ngồi phòng mới mà đang ngồi phòng **chờ** khác → tự `game_leave` phòng đó; đang ở phòng **chơi** dở → `games.err.busy`. Áp cho mọi phòng, không riêng phòng cược. Chạy sau 0110. |
| `0112_games_next.sql` | RPC `game_next(p_from, p_max)` — "Ván tiếp" một bước: khoá phòng vừa xong `FOR UPDATE`; chưa có `next_room` thì `game_create` (người gọi làm chủ), có rồi thì `game_join` + bật Sẵn sàng. Chỉ người từng ngồi phòng cũ, phòng cũ phải `finished` / `abandoned`. Chạy sau 0111. Xem docs/GAMES.md §7c. |
| `0115_member_birthday.sql` | Ngày sinh: cột `birthday date` ở `profiles` và `club_members`. `handle_new_user` đọc `birthday` từ metadata đăng ký; `approve_join_request` chép sang `club_members` (tạo mới: chép thẳng; ghép bản ghi có sẵn: chỉ điền khi đang NULL, không cần ô tick); thêm `birthday` vào danh sách trắng của `guard_member_self_update`. Không đụng `create_club`. Chạy sau 0114. |
| `0116_event_wishes.sql` | Bảng `event_wishes`: lời chúc thành viên gửi nhau theo dịp (`event`: `birthday`, `2010`…, không khoá cứng danh sách) và năm. UNIQUE (event, year, to_member, from_member) — gửi lại = sửa; không tự chúc mình; nội dung 1–300 ký tự. RLS: chỉ người nhận và người gửi ĐỌC; ghi/sửa/xoá chỉ dưới tên mình, người nhận cùng CLB. Chạy sau 0115. |

---

## 6. Việc còn lại trước khi chạy thật

- [x] RLS trên mọi bảng: user chỉ thấy CLB mình là `club_members`.
- [x] **Kiểm RLS bằng hai tài khoản khác CLB — ĐẠT 2026-09-01.**
- [x] Kiểm tra công thức xếp hạng với dữ liệu lịch sử CLB qua runner Backtest (`src/__tests__/backtest/`).
- [x] Web Push Notifications qua Supabase Edge Function (`push-send`, 0049, 0050).
- [x] Phân hệ Giải đấu (16 bảng, RPCs, 4 thể thức: KO, RR, Swiss, Double Elim - 0057..0063).
- [x] Hệ thống Dự đoán kèo & Sòng bạc Điểm Mùa (0041, 0042, 0047, 0064).
- [ ] Kiểm cờ quyền **server-side** theo `role_permissions` — hiện `has_club_perm` đã có.
- [ ] Trigger ghi `audit_logs` cho mọi bảng dính tiền (hiện mới có `match_edits`).
- [ ] Trigger/RPC sinh `transactions` khi chốt buổi, để không phụ thuộc client.
- [ ] Realtime channel theo `session_id` cho `session_lineups` + `matches`.
