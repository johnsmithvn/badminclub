-- 0116_event_wishes.sql
-- Lời chúc thành viên gửi nhau theo DỊP và theo NĂM — dùng chung cho mọi sự kiện, bắt đầu với
-- sinh nhật (BirthdayEvent.jsx). Lưu lại để người nhận xem lại và so từng năm.
--
-- * `event`: mã dịp, chữ thường/số/gạch dưới — 'birthday', '2010' (20/10), '0803' (8/3)…
--   Cố ý KHÔNG khoá cứng danh sách: thêm dịp mới không cần migration.
-- * Mỗi người chỉ gửi MỘT lời chúc cho một người, trong một dịp, một năm (UNIQUE). Gửi lại = sửa
--   (client upsert theo khoá đó).
-- * Không tự chúc mình.
--
-- Quyền (RLS):
--   * ĐỌC: chỉ người nhận và người gửi. Người khác trong CLB KHÔNG thấy (chủ CLB cũng không).
--   * GHI / SỬA / XOÁ: chỉ dưới tên chính mình (`from_member` là bản ghi của tài khoản đang gọi,
--     cùng CLB), và người nhận phải cùng CLB đó.
-- Server không kiểm "hôm nay có đúng dịp không" — đó là việc của giao diện.
--
-- Không nạp vào state `db` chung, không đi qua `diff()`: đọc/ghi thẳng (appActions: sendWish,
-- loadWishes, loadMyWish).
-- Chạy sau 0115. Chạy lại được.

BEGIN;

CREATE TABLE IF NOT EXISTS public.event_wishes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id     uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  event       text NOT NULL CHECK (event ~ '^[a-z0-9_]{1,24}$'),
  year        smallint NOT NULL CHECK (year BETWEEN 2020 AND 2200),
  to_member   uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  from_member uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  text        text NOT NULL CHECK (length(btrim(text)) BETWEEN 1 AND 300),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_wishes_not_self CHECK (to_member <> from_member),
  CONSTRAINT event_wishes_one_per_year UNIQUE (event, year, to_member, from_member)
);

CREATE INDEX IF NOT EXISTS event_wishes_to_idx ON public.event_wishes (to_member, event, year);

COMMENT ON TABLE public.event_wishes IS
  'Lời chúc theo dịp (event) và năm: sinh nhật, 20/10… Chỉ người nhận và người gửi đọc được (0116).';

ALTER TABLE public.event_wishes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS event_wishes_select ON public.event_wishes;
CREATE POLICY event_wishes_select ON public.event_wishes
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.club_members cm
       WHERE cm.user_id = auth.uid()
         AND cm.club_id = event_wishes.club_id
         AND cm.id IN (event_wishes.to_member, event_wishes.from_member)
    )
  );

DROP POLICY IF EXISTS event_wishes_insert ON public.event_wishes;
CREATE POLICY event_wishes_insert ON public.event_wishes
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.club_members f
       WHERE f.id = event_wishes.from_member AND f.user_id = auth.uid() AND f.club_id = event_wishes.club_id
    )
    AND EXISTS (
      SELECT 1 FROM public.club_members r
       WHERE r.id = event_wishes.to_member AND r.club_id = event_wishes.club_id
    )
  );

DROP POLICY IF EXISTS event_wishes_update ON public.event_wishes;
CREATE POLICY event_wishes_update ON public.event_wishes
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.club_members f
       WHERE f.id = event_wishes.from_member AND f.user_id = auth.uid() AND f.club_id = event_wishes.club_id
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.club_members f
       WHERE f.id = event_wishes.from_member AND f.user_id = auth.uid() AND f.club_id = event_wishes.club_id
    )
    AND EXISTS (
      SELECT 1 FROM public.club_members r
       WHERE r.id = event_wishes.to_member AND r.club_id = event_wishes.club_id
    )
  );

DROP POLICY IF EXISTS event_wishes_delete ON public.event_wishes;
CREATE POLICY event_wishes_delete ON public.event_wishes
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.club_members f
       WHERE f.id = event_wishes.from_member AND f.user_id = auth.uid() AND f.club_id = event_wishes.club_id
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_wishes TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
