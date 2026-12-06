-- 0114_games_colat_clock.sql — Cờ lật: đồng hồ tổng mỗi bên như Cờ vua (options.clock = 5 | 10 | 15 phút, +5 giây mỗi
-- nước đã đi). Hết giờ là thua, bất kể số quân. Không có xin hoà.
--
-- CHẠY SAU 0113 (cần game_chess_mins / game_chess_deal của 0105, game_colat_flips của 0076). Chạy lại được: CREATE OR REPLACE.
-- Chỉ THÊM / THAY hàm — không đổi bảng, không đụng Elo / điểm mùa / sổ quỹ.
--   game_colat_run(room)     — dựng lại ván từ log (luật + đồng hồ, chép lib/games/colat.js + chessClock.js)
--                              → o_result (kết quả, NULL = chưa xong) + o_due (hạn của người tới lượt, NULL = không chạy).
--   game_colat_result(room)  — THAY bản 0076, đọc game_colat_run. Ván không đồng hồ chấm y như cũ (cùng bộ ván mẫu).
--   game_colat_check(...)    — (game_move gọi) { start } chỉ server ghi; { draw } không có; { timeout } chỉ nhận khi
--                              now() đã qua hạn (games.err.notYet).
--   game_colat_deal(room)    — (game_start gọi) phòng có đồng hồ thì ghi nước 1 { start: true } (= game_chess_deal).
-- Khác Cờ vua: Cờ lật có mất lượt nên KHÔNG dùng được game_chess_deadline (đổi lượt luân phiên theo số nước) — hạn
-- tính trong lúc dựng bàn, nên ai tới lượt luôn đúng.

BEGIN;

CREATE OR REPLACE FUNCTION public.game_colat_run(p_room uuid, OUT o_result jsonb, OUT o_due timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c_inc   CONSTANT numeric := 5;   -- = INC_SEC (chessClock.js)
  v_b     smallint[];
  v_turn  int := 0;
  v_ply   int := 0;
  v_over  boolean := false;
  v_lost  int;                     -- ghế thua vì hết giờ; NULL = hết ván theo số quân
  v_mins  int;
  v_left  numeric[];               -- giây còn lại mỗi ghế (tính tới v_since)
  v_since timestamptz;             -- giờ bắt đầu lượt hiện tại; NULL = không đồng hồ / chưa có { start }
  m       record;
  v_cn    numeric;
  v_cell  int;
  v_flip  int[];
  v_n0    int;
  v_n1    int;
  i       int;
BEGIN
  SELECT game_chess_mins(options) INTO v_mins FROM game_rooms WHERE id = p_room;
  v_mins := COALESCE(v_mins, 0);
  v_left := ARRAY[v_mins * 60, v_mins * 60]::numeric[];
  v_b := array_fill(NULL::smallint, ARRAY[64]);
  FOREACH i IN ARRAY ARRAY[27, 36] LOOP v_b[i + 1] := 1; END LOOP;
  FOREACH i IN ARRAY ARRAY[28, 35] LOOP v_b[i + 1] := 0; END LOOP;

  FOR m IN SELECT seat, move, created_at FROM game_moves WHERE room_id = p_room ORDER BY seq LOOP
    -- Nước sai bị BỎ QUA như replay(). Thứ tự kiểm = colat.validate: draw → start → hết ván → timeout → nước thường.
    IF m.move ? 'draw' THEN CONTINUE; END IF;
    IF m.move -> 'start' = 'true'::jsonb THEN
      IF v_mins > 0 AND v_since IS NULL AND v_ply = 0 THEN v_since := m.created_at; END IF;
      CONTINUE;
    END IF;
    IF v_over THEN CONTINUE; END IF;
    IF m.move -> 'timeout' = 'true'::jsonb THEN          -- game_colat_check đã chặn báo sớm
      IF v_since IS NOT NULL THEN v_over := true; v_lost := v_turn; END IF;
      CONTINUE;
    END IF;
    IF m.seat IS DISTINCT FROM v_turn THEN CONTINUE; END IF;
    IF jsonb_typeof(m.move -> 'cell') IS DISTINCT FROM 'number' THEN CONTINUE; END IF;
    v_cn := (m.move ->> 'cell')::numeric;
    IF v_cn <> trunc(v_cn) OR v_cn NOT BETWEEN 0 AND 63 THEN CONTINUE; END IF;
    v_cell := v_cn::int;
    v_flip := game_colat_flips(v_b, v_cell, v_turn);   -- ô có quân cũng ra rỗng
    IF cardinality(v_flip) = 0 THEN CONTINUE; END IF;

    -- Đồng hồ (= tick): trừ thời gian nghĩ của người đi; âm = đi khi đã hết giờ → thua, nước không tính; còn thì +c_inc.
    IF v_since IS NOT NULL THEN
      v_left[v_turn + 1] := v_left[v_turn + 1] - GREATEST(0, extract(epoch FROM m.created_at - v_since));
      IF v_left[v_turn + 1] < 0 THEN v_over := true; v_lost := v_turn; CONTINUE; END IF;
      v_left[v_turn + 1] := v_left[v_turn + 1] + c_inc;
      v_since := m.created_at;
    END IF;

    v_b[v_cell + 1] := v_turn;
    FOREACH i IN ARRAY v_flip LOOP v_b[i + 1] := v_turn; END LOOP;
    v_ply := v_ply + 1;

    IF EXISTS (SELECT 1 FROM generate_series(0, 63) AS x WHERE cardinality(game_colat_flips(v_b, x, 1 - v_turn)) > 0) THEN
      v_turn := 1 - v_turn;
    ELSIF NOT EXISTS (SELECT 1 FROM generate_series(0, 63) AS x WHERE cardinality(game_colat_flips(v_b, x, v_turn)) > 0) THEN
      v_over := true;
    END IF;   -- còn lại: đối phương mất lượt, người vừa đi đi tiếp (đồng hồ của họ chạy tiếp từ v_since)
  END LOOP;

  IF NOT v_over THEN
    IF v_since IS NOT NULL THEN o_due := v_since + make_interval(secs => v_left[v_turn + 1]); END IF;
    RETURN;
  END IF;
  SELECT count(*) FILTER (WHERE x = 0), count(*) FILTER (WHERE x = 1) INTO v_n0, v_n1 FROM unnest(v_b) AS x;
  IF v_lost IS NOT NULL THEN
    o_result := jsonb_build_object('winners', jsonb_build_array(1 - v_lost), 'draw', false,
      'scores', jsonb_build_object('0', v_n0, '1', v_n1), 'reason', 'time');
  ELSE
    o_result := jsonb_build_object(
      'winners', CASE WHEN v_n0 = v_n1 THEN '[]'::jsonb ELSE jsonb_build_array(CASE WHEN v_n0 > v_n1 THEN 0 ELSE 1 END) END,
      'draw', v_n0 = v_n1,
      'scores', jsonb_build_object('0', v_n0, '1', v_n1));
  END IF;
END;
$$;

-- game_finish (0075) tìm hàm này theo tên — giữ nguyên chữ ký của 0076.
CREATE OR REPLACE FUNCTION public.game_colat_result(p_room uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT o_result FROM public.game_colat_run(p_room) $$;

CREATE OR REPLACE FUNCTION public.game_colat_check(p_room uuid, p_seat integer, p_move jsonb)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
BEGIN
  IF p_move ? 'start' THEN RETURN 'games.err.badMove'; END IF;   -- chỉ server ghi (game_colat_deal)
  IF p_move ? 'draw' THEN RETURN 'games.err.badMove'; END IF;    -- Cờ lật không có xin hoà
  IF NOT (p_move ? 'timeout') THEN RETURN NULL; END IF;           -- nước thường: game_colat_run bỏ qua nước sai luật
  SELECT * INTO r FROM game_colat_run(p_room);
  IF r.o_result IS NOT NULL THEN RETURN 'games.err.over'; END IF;
  IF r.o_due IS NULL THEN RETURN 'games.err.badMove'; END IF;
  IF now() < r.o_due THEN RETURN 'games.err.notYet'; END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.game_colat_deal(p_room uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public
AS $$ SELECT public.game_chess_deal(p_room) $$;

REVOKE ALL ON FUNCTION public.game_colat_run(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.game_colat_result(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.game_colat_check(uuid, integer, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.game_colat_deal(uuid) FROM PUBLIC, anon, authenticated;

COMMIT;
