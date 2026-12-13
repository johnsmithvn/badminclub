# TASKS.md

**Version:** v3.0.0 · **Updated:** 2026-12-13

Việc CÒN MỞ của dự án. Cập nhật file này khi xong một mục — đừng để nó nói dối.
Xong mục nào thì chuyển nó sang `TASKS_ARCHIVE.md` (đúng Phase/Đợt gốc), đừng để lại đây.

Ký hiệu: `[x]` xong và đã kiểm · `[~]` đang làm · `[ ]` chưa làm.

> **Lịch sử:** mọi Phase/Đợt đã xong (Phase 0 → Đợt 24, tới 2026-09-29) nằm ở
> `docs/TASKS_ARCHIVE.md`, giữ nguyên văn. Mỗi mục dưới đây ghi rõ nó từ Phase/Đợt nào để tra
> ngữ cảnh ở đó. Lưu ý: module Kho cầu và Tầng B (giá thành từng buổi) đã bị gỡ bỏ — xem
> `FEATURES.md` §6 và `DATABASE.md` §3.

---

## Việc còn mở

### Cố ý hoãn — có lý do, không phải quên _(từ Phase 7)_

- [ ] **Chống gian lận cược điểm mùa trong game** (0110, chủ dự án hoãn 2026-11-16: "ai làm thế, có lỗ hổng tính sau").
      Danh sách lỗ hổng ở `docs/GAMES.md` §4c. Việc đầu tiên khi cần: `game_finish` với Cờ vua / Cờ tướng / Cờ úp chỉ nhận
      kết quả khi người gọi không nằm trong `winners`. Sau đó mới tính giới hạn kèo / ngày / cặp.

- [ ] **Realtime channel theo `session_id`** cho `session_lineups` + `matches` (handoff 05).
      Hoãn vì: `reload()` từ server giữa lúc người điều phối đang kéo thả sẽ ăn mất thao tác
      đang làm. Phần chống xung đột cần thiết kế riêng, không phải mấy dòng `subscribe`.
- [ ] **Nhận lời mời qua SĐT** (handoff 01 §4.2). Phần TẠO đã xong đúng spec: bản ghi
      `club_invites` + pill "Đã mời DD/MM" trên dòng thành viên. Phần NHẬN (mở link → tạo
      tài khoản → tự ghép vào đúng bản ghi) cần gửi SMS — chưa có kinh phí. Hai cách ghép còn
      lại (mã CLB, gợi ý trùng SĐT) chạy được nên không chặn ai.
- [ ] ~~Trigger ghi `audit_logs` cho mọi bảng dính tiền.~~ **Hoãn vô thời hạn 2026-08-24:** sau P6
      thì `transactions` đã là bản ghi bất biến có ngày, có người, có nguồn gốc — `audit_logs` ghi
      lại gần đúng cùng thứ đó lần thứ hai. Mở lại khi thật sự cần truy vết ai sửa gì.
- [ ] Đẩy lên Supabase cloud: đổi `VITE_SUPABASE_URL` + `ANON_KEY`, chạy migration bằng `supabase db push`

### P6b · Sổ quỹ ghi thật — migration `0013` + đổi `lib/ledger.js` _(từ Phase 9)_

> **Hoãn 2026-09-01 sau khi rà lại.** Sau P6a thì phần *"tiền đang sai"* đã hết; phần còn lại của
> P6 là *"đọc sổ minh bạch hơn"*: dấu vết ai ghi lúc nào · tách từng lần thu thành từng dòng ·
> xoá mềm khi tick nhầm · link tiền ứng ↔ tiền trả nợ. Đánh giá lại sau khi có P7 — lúc đó màn
> Đối chiếu quỹ sẽ chỉ ra sổ còn thiếu gì thật.
>
> **Mốc cutoff: chưa cần quyết.** User xác nhận 2026-09-01 **chưa có dữ liệu thật** — không có
> lịch sử nào để bảo tồn, nên khi làm P6b cứ ghi thật từ đầu. Câu hỏi cutoff chỉ có nghĩa khi sổ
> đã chạy vài tháng.

- [ ] Tách từng LẦN thu thành từng dòng riêng — cần bảng `transactions` thật, làm ở **P6**.
      Hiện một khoản = một dòng mang tổng đã nhận.
- [ ] Mỗi sự kiện ở `DATABASE.md` §3.1 ghi ngay một dòng `transactions` kèm `ref_type` + `ref_id`.
- [ ] **Bỏ tick → XOÁ MỀM, không ghi dòng đảo chiều — chốt 2026-08-24.** Bỏ tick hầu hết là sửa
      nhầm chứ không phải giao dịch hoàn tiền; ghi đảo chiều thì sổ đầy cặp +250k/−250k của người
      bấm nhầm. Xoá mềm (`deleted_at` + ai xoá) vẫn giữ đủ lịch sử mà không rác. User đã nêu:
      *"vụ tích nhầm gây rác có thể xảy ra, sau này có thể làm UX chặt chẽ chỗ đấy sau cũng được."*
- [ ] `ledger()` chuyển thành đọc một bảng. Xoá dần **7 nhánh suy ra** (`dues` · `sessionGuests` ·
      `sessions` bán sân · `sessions` sân thuê thêm · `courtBills` · `purchases` · `adjustments`).
      Chỉ `db.manual` và số dư mang sang là dòng thật. **Đếm lại 2026-08-24 — trước ghi nhầm là 5,
      sót `courtBills` và `purchases`, mà đó chính là hai nhánh luật người giữ quỹ đụng vào.**
- [ ] **CUTOFF, không backfill — user chốt 2026-08-24.** Lấy một mốc ngày: từ mốc trở đi sổ ghi
      thật, trước mốc giữ nguyên số suy ra. Backfill là sinh ra chứng từ chưa từng tồn tại.
- [ ] **Áp luật người giữ quỹ** (xem khối ⚖️ trên): dòng `transactions` chỉ sinh khi tiền qua két
      chủ CLB; còn lại vào `member_payables` / khoản nợ ngược.
- [ ] **Link hai chiều tiền ứng ↔ tiền trả nợ** — user yêu cầu 2026-08-24: transaction trả nợ
      phải trỏ ngược về khoản ứng (`ref_type` + `ref_id`) để đọc được *"chi 3.300.000 này là trả
      khoản Thúy ứng mua cầu ngày 05/08"*. Đây là lý do P5 phải để sẵn chỗ móc.
- [ ] Đây là mục đã treo ở "Quyết định đang chờ user" — **đã chốt: làm, nhưng sau cùng.**

### Sau đó — đã có bảng, chưa cần code _(Phase 8)_

- [ ] Nhắc điểm danh / đóng quỹ / nợ (`notifications`)
- [ ] **Thông báo cho hai luồng thanh toán — gắn nợ sau khi dựng xong 0018 (2026-09-02).**
      Bảng `notifications` ĐÃ CÓ từ `0001_init.sql` (`member_id`, `kind`, `channel`, `payload`,
      `status`) và app chưa dùng. Chỉ cần nới `CHECK (channel IN ('push','zalo'))` thêm `'inapp'`.

      **Luồng 1 — tiền VÀO (thành viên tự khai, có duyệt).** Báo khi chủ CLB / thủ quỹ
      duyệt hoặc từ chối.
      · Duyệt — dựng lại được bất cứ lúc nào: `paid = true AND claimed_at IS NOT NULL` chính là
        dấu "khoản này do thành viên tự khai rồi được duyệt" — cố ý giữ `claimed_at` khi duyệt
        chính là để dành cho việc này.
      · **Từ chối — KHÔNG dựng lại được.** Nó đặt `claimed_at = NULL`, sau đó không phân biệt
        được "vừa bị từ chối" với "chưa khai bao giờ". Dòng `notifications` **phải ghi ngay tại
        thời điểm từ chối**, không backfill được. Điểm móc: `appActions.js: rejectClaim()` — một
        hàm duy nhất, cố ý không rải `claimedAt: null` trong JSX.

      **Luồng 2 — tiền RA (CLB trả / hoàn, không có duyệt).** Báo khi quỹ đã chuyển tiền
      cho thành viên. Điểm móc: `Debts.jsx: RefundConfirm` → `run()` (gọi `settleAdjust` /
      `repayAdvance`). Luồng này không thêm cột nào, trạng thái nằm sẵn ở `paid_at` / `repaid_at`
      nên dựng lại được — không gấp như nhánh từ chối ở trên.

      **Chưa có realtime** ([Phase 8] cùng danh sách này): hiện phải F5 mới thấy. Thông báo
      cần realtime hoặc polling — quyết ở lúc đó, không ảnh hưởng schema.
- [ ] Zalo OA (`zalo_links`) — hiện tại chỉ có "copy báo cáo Zalo" dạng text
- [ ] Bản mobile cho vai `member`: 3 màn Trang chủ · Chia sân · Cá nhân (density Driver App)

### Trần đã biết, chưa sửa

_Từ Đợt 1:_

- [ ] **Trần đã biết, chưa sửa:** một op lỗi CỐ ĐỊNH (khoá ngoại, RLS chặn) vẫn làm kẹt hàng đợi
      đồng bộ như cũ — đợt này chỉ gỡ nguyên nhân hay gặp nhất. Đã đặt `ponytail:` ở
      `storage.js: flush()` kèm hai đường nâng cấp (reload đè state, hoặc ảnh chụp từng phần).
      Mở lại khi gặp ca thứ hai.

_Từ Đợt 4:_

- [ ] **Trần đã biết, chưa sửa:** `linkMemberUser` (ghép từ bảng Tài khoản & quyền, không qua RPC)
      vẫn đổi hai dòng trong CÙNG một câu upsert — gán `user_id` mới và bỏ ghép dòng cũ. Thứ tự
      phụ thuộc thứ tự mảng `db.members`, chạm UNIQUE `(club_id, user_id)` là kẹt hàng đợi đồng bộ.
      UI hiện chỉ cho chọn tài khoản CHƯA gắn bản ghi nào nên chưa nổ. Mở lại khi gặp ca thật.

### Tạm bỏ qua _(từ Đợt 4)_

- [ ] **GỘP hai bản ghi cùng một người (User tự ghép được, tạm bỏ qua theo quyết định của user 2026-09-03).**

---

## Quyết định đang chờ user

| Việc | Vì sao cần user | Chặn cái gì |
| --- | --- | --- |
| ~~**Mốc cutoff của P6**~~ | **Không còn chặn 2026-09-01:** chưa có dữ liệu thật nên không có lịch sử để bảo tồn — P6b ghi thật từ đầu | — |
| ~~Chạy `npm run build`~~ | **Xong 2026-09-02** — build pass | — |
| ~~Script kiểm RLS bằng 2 tài khoản~~ | **Xong 2026-09-01** | — |
| Dữ liệu thật của CLB (Excel) | cần số quỹ mang sang + danh sách thật | nhập liệu ban đầu |

**Đã chốt, không hỏi lại:** dựng + chạy DB (xong 2026-08-24) · P6 dùng **cutoff** không backfill ·
**không** làm `wallets` (T1) · **không** thêm công tắc tắt nhắc kiểm kho · thiết kế khách (Phase 10)
làm sau P5–P7 và phải thảo luận trước · két = vai `owner` + `treasurer` · két tự ứng thì ghi CHI
thẳng không tạo nợ.
