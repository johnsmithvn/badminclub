-- 0115_member_birthday.sql
-- Thêm ngày sinh cho thành viên, phục vụ sự kiện chúc mừng sinh nhật (banner + thiệp, cùng khung
-- với 20/10 trong SakuraEvent.jsx).
--
-- Ngày sinh đi đúng đường của giới tính / trình độ:
--   form đăng ký → metadata → trigger `handle_new_user` → `profiles.birthday`
--   → chủ CLB duyệt (`approve_join_request`) → `club_members.birthday`.
--
-- 1. Cột `birthday date` ở `profiles` và `club_members`. NULL = chưa khai (form không bắt buộc).
-- 2. `handle_new_user` (bản trước ở 0010) đọc thêm `birthday` từ metadata.
-- 3. `approve_join_request` (bản trước ở 0015) chép ngày sinh sang bản ghi CLB:
--    tạo mới thì chép thẳng; ghép vào bản ghi có sẵn thì CHỈ điền khi bản ghi đó chưa có
--    ngày sinh — không cần thêm ô tick trong bảng ghép, mà cũng không đè số chủ CLB đã nhập.
-- 4. Thành viên tự sửa được ngày sinh của mình: thêm `birthday` vào danh sách trắng của
--    `guard_member_self_update()` (bản trước ở 0053).
--
-- KHÔNG đụng `create_club`: chủ CLB tự tạo CLB thì tự khai ngày sinh ở hồ sơ sau.
-- Chạy sau 0114. Chạy lại được (IF NOT EXISTS + CREATE OR REPLACE).

BEGIN;

/* ==================== 1. Cột ==================== */
ALTER TABLE public.profiles     ADD COLUMN IF NOT EXISTS birthday date;
ALTER TABLE public.club_members ADD COLUMN IF NOT EXISTS birthday date;

COMMENT ON COLUMN public.profiles.birthday IS
  'Ngày sinh khai lúc đăng ký (NULL = chưa khai). Chép sang club_members khi được duyệt vào CLB (0115).';
COMMENT ON COLUMN public.club_members.birthday IS
  'Ngày sinh thành viên (NULL = chưa khai). Dùng cho sự kiện chúc mừng sinh nhật. Tự sửa được (0115).';

/* ==================== 2. handle_new_user ==================== */
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE base text; uname text; n int := 0;
BEGIN
  -- Form đăng ký không hỏi tên đăng nhập nữa: EMAIL là tên đăng nhập. Nhưng cột `username` vẫn
  -- NOT NULL UNIQUE và `resolve_login` vẫn cho đăng nhập bằng nó (tài khoản cũ đang dùng), nên
  -- sinh từ phần trước dấu @. Trùng thì thêm số: `abc@gmail.com` và `abc@yahoo.com` cùng ra
  -- 'abc', không xử lý thì người thứ hai đâm vào UNIQUE và đọc một câu lỗi về thứ họ chưa nhập.
  base := regexp_replace(lower(split_part(NEW.email, '@', 1)), '[^a-z0-9._-]', '', 'g');
  base := left(base, 24);
  IF length(base) < 3 THEN base := 'user' || base; END IF;

  uname := base;
  -- ponytail: vòng lặp này không khoá gì cả — hai người đăng ký CÙNG một base trong cùng mili
  -- giây vẫn có thể chọn trùng và người sau nhận lỗi UNIQUE (client dịch thành câu tiếng Việt).
  -- Muốn chắc thì phải retry trong EXCEPTION hoặc thêm sequence; chưa đáng cho ca hiếm đó.
  WHILE EXISTS (SELECT 1 FROM profiles WHERE username = uname::citext) LOOP
    n := n + 1;
    uname := base || n::text;
  END LOOP;

  INSERT INTO public.profiles (id, username, email, phone, name, nick, gender, level, birthday)
  VALUES (
    NEW.id,
    -- Vẫn nhận username client gửi (nếu có) để không phá client cũ; không gửi thì dùng bản tự sinh.
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'username', ''), uname),
    NEW.email,
    NULLIF(NEW.raw_user_meta_data->>'phone', ''),
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'name', ''), split_part(NEW.email, '@', 1)),
    NULLIF(NEW.raw_user_meta_data->>'nick', ''),
    (NULLIF(NEW.raw_user_meta_data->>'gender', ''))::gender,
    NULLIF(NEW.raw_user_meta_data->>'level', ''),   -- text, KHÔNG cast enum
    -- 'YYYY-MM-DD' từ <input type="date">. Chuỗi sai định dạng thì cast nổ và đăng ký thất bại —
    -- chỉ xảy ra khi gọi thẳng API, form không gửi được thứ đó.
    (NULLIF(NEW.raw_user_meta_data->>'birthday', ''))::date
  );
  RETURN NEW;
END;
$$;

/* ==================== 3. approve_join_request ==================== */
CREATE OR REPLACE FUNCTION public.approve_join_request(
  p_request   uuid,
  p_member_id uuid   DEFAULT NULL,
  p_fields    text[] DEFAULT '{}'
)
RETURNS club_members
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE req club_join_requests; u profiles; m club_members; c clubs; f text[];
BEGIN
  SELECT * INTO req FROM club_join_requests WHERE id = p_request AND status = 'pending';
  IF req.id IS NULL THEN RAISE EXCEPTION 'Yêu cầu không tồn tại hoặc đã xử lý'; END IF;
  IF NOT has_club_perm(req.club_id, 'members') THEN RAISE EXCEPTION 'Không có quyền duyệt thành viên'; END IF;

  SELECT * INTO u FROM profiles WHERE id = req.user_id;
  SELECT * INTO c FROM clubs WHERE id = req.club_id;
  IF u.id IS NULL AND p_member_id IS NULL THEN
    RAISE EXCEPTION 'Người xin vào chưa có hồ sơ. Ghép họ vào một bản ghi thành viên có sẵn, hoặc bảo họ đăng nhập lại một lượt.';
  END IF;

  f := COALESCE(p_fields, '{}');

  IF p_member_id IS NOT NULL THEN
    UPDATE club_members SET user_id = NULL
     WHERE club_id = req.club_id AND user_id = req.user_id AND id <> p_member_id;

    UPDATE club_members SET
      user_id       = req.user_id,
      linked_at     = now(),
      name          = CASE WHEN 'name' = ANY (f) AND COALESCE(NULLIF(u.nick, ''), NULLIF(u.name, '')) IS NOT NULL
                           THEN COALESCE(NULLIF(u.nick, ''), u.name) ELSE name END,
      phone         = CASE WHEN 'phone' = ANY (f) AND NULLIF(u.phone, '') IS NOT NULL
                           THEN u.phone ELSE phone END,
      email         = CASE WHEN 'email' = ANY (f) AND u.email IS NOT NULL
                           THEN u.email ELSE email END,
      full_name     = CASE WHEN 'fullName' = ANY (f) AND NULLIF(u.name, '') IS NOT NULL
                           THEN u.name ELSE full_name END,
      gender        = CASE WHEN 'gender' = ANY (f) AND u.gender IS NOT NULL
                           THEN u.gender ELSE gender END,
      level         = CASE WHEN 'level' = ANY (f) AND u.level = ANY (c.levels)
                           THEN u.level ELSE level END,
      avatar_url    = CASE WHEN 'avatarUrl' = ANY (f) AND NULLIF(u.avatar_url, '') IS NOT NULL
                           THEN u.avatar_url ELSE avatar_url END,
      qr_url        = CASE WHEN 'qrUrl' = ANY (f) AND NULLIF(u.qr_url, '') IS NOT NULL
                           THEN u.qr_url ELSE qr_url END,
      bank_holder   = CASE WHEN 'bankHolder' = ANY (f) AND NULLIF(u.bank_holder, '') IS NOT NULL
                           THEN u.bank_holder ELSE bank_holder END,
      bank_no       = CASE WHEN 'bankNo' = ANY (f) AND NULLIF(u.bank_no, '') IS NOT NULL
                           THEN u.bank_no ELSE bank_no END,
      bank_name     = CASE WHEN 'bankName' = ANY (f) AND NULLIF(u.bank_name, '') IS NOT NULL
                           THEN u.bank_name ELSE bank_name END,
      bank_accounts = CASE WHEN 'bankAccounts' = ANY (f) AND u.bank_accounts IS NOT NULL AND jsonb_array_length(u.bank_accounts) > 0
                           THEN COALESCE(club_members.bank_accounts, '[]'::jsonb) || u.bank_accounts
                           ELSE bank_accounts END,
      -- Không qua ô tick: bản ghi CLB chưa có ngày sinh thì lấy của tài khoản, có rồi thì giữ.
      birthday      = COALESCE(club_members.birthday, u.birthday)
     WHERE id = p_member_id AND club_id = req.club_id
    RETURNING * INTO m;

    IF m.id IS NULL THEN RAISE EXCEPTION 'Bản ghi thành viên không thuộc CLB này'; END IF;
  ELSE
    INSERT INTO club_members (
      club_id, user_id, role, name, full_name, phone, email, gender, level,
      avatar_url, qr_url, bank_holder, bank_no, bank_name, bank_accounts, birthday, joined_at, linked_at
    )
    VALUES (
      req.club_id, u.id, 'member',
      COALESCE(NULLIF(u.nick, ''), u.name), u.name, u.phone, u.email,
      COALESCE(u.gender, 'nam'),
      CASE WHEN u.level = ANY (c.levels) THEN u.level ELSE c.levels[1] END,
      u.avatar_url, u.qr_url, u.bank_holder, u.bank_no, u.bank_name, COALESCE(u.bank_accounts, '[]'::jsonb),
      u.birthday, CURRENT_DATE, now()
    )
    RETURNING * INTO m;
  END IF;

  UPDATE club_join_requests
     SET status = 'approved', matched_member_id = m.id, reviewed_by = auth.uid(), reviewed_at = now()
   WHERE id = p_request;
  RETURN m;
END;
$$;

/* ==================== 4. guard_member_self_update ==================== */
CREATE OR REPLACE FUNCTION public.guard_member_self_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF has_club_perm(NEW.club_id, 'members') THEN RETURN NEW; END IF;

  -- Danh sách trắng các cột thành viên tự sửa được trên hồ sơ CỦA CHÍNH MÌNH.
  -- Ai thêm cột trang trí mới vào club_members thì phải ghé lại đây, không thì tính năng đó
  -- im lặng hỏng với mọi tài khoản không phải chủ CLB.
  IF (to_jsonb(NEW) - 'name' - 'full_name' - 'avatar_url' - 'badge_shelf' - 'signature' - 'birthday')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'name' - 'full_name' - 'avatar_url' - 'badge_shelf' - 'signature' - 'birthday') THEN
    RAISE EXCEPTION 'Bạn chỉ đổi được tên hiển thị, tên đầy đủ, ảnh đại diện, kệ danh hiệu, châm ngôn và ngày sinh của mình. Trình độ, số điện thoại và vai trò phải nhờ chủ CLB duyệt.';
  END IF;

  IF length(coalesce(trim(NEW.name), '')) = 0 THEN
    RAISE EXCEPTION 'Tên hiển thị không được để trống';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.guard_member_self_update() IS
  'Gác CỘT cho club_members: không có quyền members thì chỉ đổi được name, full_name, avatar_url, badge_shelf, signature, birthday. Gác DÒNG là việc của policy cm_update_self_name.';

COMMIT;

NOTIFY pgrst, 'reload schema';
