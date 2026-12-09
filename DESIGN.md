# DESIGN.md

**Version:** v0.6.0 · **Updated:** 2026-10-17

Hệ thiết kế của app là **TDMS**, lấy nguyên từ handoff. **Không hard-code màu/chữ/khoảng cách mới**
— mọi giá trị đi qua `var(--*)`. Đọc file này trước khi sửa bất cứ thứ gì thuộc UI/CSS/layout.

---

## 1. Nạp design system

`src/main.jsx` import đúng một file: `#styles/index.css` (nó `@import` 10 file token theo thứ tự trong `styles/tokens/`).
Component import từ `#ds` (hoặc `src/components/ds/index.js`):

```jsx
import { Card, StatCard, DataTable, Button, Select, Switch, Tabs, Alert, Dialog } from '#ds'
```

> `src/components/ds/index.js` là **file sinh ra** từ `_ds_bundle.js` của handoff. **Đừng sửa tay.**
> Hai chỗ đã cố ý can thiệp, có ghi chú trong file: (1) xoá block `Icon` bản CDN,
> (2) ghi đè `__ds_scope.Icon` bằng `lucide-react` (`src/components/ds/icons.js`). Nếu regenerate thì phải làm lại hai chỗ đó.

## 2. Màu

| Token | Giá trị | Dùng ở đâu |
| --- | --- | --- |
| `--navy-700` | `#0D2B5E` | sidebar, nút primary, tiêu đề, chip đang chọn |
| `--teal-500` | `#00B2A9` | trạng thái đang chạy, ô logo, cột thu, thanh tiến độ |
| `--surface-page` | xám 50 | nền trang |
| `--surface-card` | trắng | thẻ, header |
| `--surface-inset` | xám nhạt | header bảng, thanh điều khiển trận, hover dòng |
| `--surface-sunken` | xám | rãnh thanh tiến độ, thẻ "Vắng" |
| `--surface-brand-soft` | navy rất nhạt | thân sân, pill vai, khối ngày, dải nhắc quyền |
| `--surface-accent-soft` | teal rất nhạt | thẻ "Có mặt", người đang chọn |
| `--border-subtle` / `--border-strong` / `--border-nav` | | hairline thẻ · ô trống dashed · viền sidebar |
| `--text-primary` / `--text-secondary` / `--text-muted` | | chữ chính · phụ · caption |

**Trạng thái** (mỗi cái có cặp `-bg` / `-fg`):

```
--status-scheduled  xanh dương   Chưa mở · "Đã mời"
--status-transit    teal         Đã mở · đang diễn ra
--status-delivered  xanh lá      Đã chốt · đã ghép tài khoản · khách đã trả
--status-delayed    amber        công nợ · lệch trình độ · gợi ý trùng SĐT
--status-incident   đỏ           cột chi · quỹ bù dương
--status-idle       xám          Đã hủy · chưa có tài khoản
```

**Màu trình độ** (`money.js: levelStyle`) — dùng hàm này, đừng viết lại map:
`Newbie → status-idle` · `TBY → status-scheduled` · `TB- → status-transit` · `TB → status-delivered`.

### 2.1 Hai hex chép tay nằm ngoài token — đổi màu là phải sửa cả hai

PWA đọc màu từ file tĩnh, không đọc được CSS variable, nên hai giá trị dưới đây là hex **chép
tay**. Chúng chỉ hiện ở thanh trạng thái điện thoại và màn splash lúc mở app, nên trôi lệch khỏi
token thì không ai phát hiện ra trong lúc dùng thường ngày.

| Nơi | Giá trị | Phải khớp token |
| --- | --- | --- |
| `public/manifest.json` → `theme_color` | `#00B2A9` | `--teal-500` (`tokens/colors.css`) |
| `public/manifest.json` → `background_color` | `#0B1220` | `--surface-page` dark (`tokens/dark.css`) |
| `index.html` → 2 thẻ `<meta name="theme-color">` | `#00B2A9` / `#0B1220` | như trên |

Đổi `--teal-500` hoặc `--surface-page` dark → sửa luôn ba chỗ này.

### 2.2 Kính trên nền bầu trời

Các trang trong `app.json → sky.routes` (nền + nhân vật) và `sky.bgRoutes` (trang con, chỉ nền đứng yên) vẽ
nền bầu trời động phía sau (`layout/SkyBackdrop.jsx`, chi tiết `docs/HOME_SKY.md`). `AppLayout`
gắn component đó + `data-sky` + nền gốc trong suốt; `effects.css → [data-sky]` cho alpha vào đúng
các token dưới, **giữ nguyên màu** của `dark.css` / `semantic.css`:

| Token | Alpha | Ghi chú |
| --- | --- | --- |
| `--surface-card` · `--field-bg` | .74 | |
| `--surface-inset` | .65 | |
| `--surface-nav` | .70 | sidebar, footer nav mobile, header mobile (`AppHeader` đổi sang token này trên trang có nền) |
| `--surface-accent-soft` · `--surface-brand-soft` | .92 | chỉ bản sáng (bản tối vốn đã trong) |

Được `backdrop-filter: saturate(160%) blur(14px)`: phần tử có `background` inline chứa
`var(--surface-card)` (thẻ lồng trong thẻ thì không mờ lần nữa), `nav` / `header` dùng
`var(--surface-nav)`, và phần tử `position: sticky` có nền (cột ghim bảng, thanh lọc). Dialog dùng
`--surface-overlay` nên vẫn đặc; `--surface-page` không đổi (thanh dính nền trang vẫn đặc).

**Giới hạn GPU:** mỗi phần tử có `backdrop-filter` cần vùng đệm bằng đúng kích thước nó × mật độ điểm
ảnh. Thẻ cao trên điện thoại (×3) vượt giới hạn texture → Chrome bỏ không vẽ, nội dung mất từ một
đường cắt ngang. Vì vậy:
- **Mobile (≤ 768px):** thẻ và ô dính **không** làm mờ; bù bằng thẻ đặc hơn — `--surface-card` ·
  `--field-bg` .9, `--surface-inset` .85. Chỉ `nav` / `header` (thấp) còn mờ.
- **Trong dialog** (`[aria-modal]` hoặc lớp phủ `position: fixed` có `backdrop-filter` như
  `ModalOverlay`): thẻ không làm mờ ở mọi màn — nền dialog đặc, mờ không thấy gì mà vẫn tốn.
- Đừng thêm `backdrop-filter` lên phần tử có thể cao hơn ~1 màn hình.

- `backdrop-filter` biến phần tử thành khung chứa của con `position: fixed` — lớp phủ / modal đặt
  bên trong thẻ sẽ chỉ phủ trong thẻ. Đã chặn chung bằng `[style]:has([style*="position: fixed"])`
  (đang chứa con fixed thì tạm bỏ mờ), nhưng vẫn nên render modal ở cấp trang. Lớp phủ viết bằng
  class CSS (không inline) thì luật này **không** thấy.
- Thêm / bớt trang có nền: sửa `app.json → sky`, test `lib/sky.test.js` khoá danh sách.
- Bảng màu bầu trời (trời, trăng, mây, nhân vật) là tranh vẽ, cố ý nằm ngoài token — giống bảng màu
  Sakura của `SakuraEvent.jsx`.
- **Không gắn `backdrop-filter` (không dùng `var(--surface-card)`) cho khung cao cả trang** — luật kính
  sẽ làm mờ nó và vượt giới hạn GPU. Khung lớn dùng trắng / tối mờ viết thẳng.
- Luật tạm dừng trời khi mở popup chỉ dò `[aria-modal]` (DS Dialog, `ModalOverlay` đều gắn). Đừng thêm
  `:has([style*=…])` ở gốc trang: mỗi lần một style đổi, trình duyệt phải quét lại cả cây DOM.

**Quy tắc hiệu năng điện thoại (nền trời + trang nặng)** — điện thoại có ngân sách bộ nhớ vẽ nhỏ; vượt là Chrome bỏ
vẽ một phần (mất mảng nội dung, sheet trống nửa dưới):
- Không `filter: blur()` lên khối chỉ là dải màu (radial / linear gradient đã mềm sẵn); rìa cứng thì dùng `mask-image`.
- Không `drop-shadow` / `blur` trên phần tử có animation chạy liên tục (mỗi khung hình tính lại bộ lọc) — trên điện
  thoại bỏ hẳn, desktop chỉ khi phần tử nhỏ.
- Lớp cỡ cả màn có animation (sao lấp lánh…) là một vùng đệm GPU cỡ màn hình × mật độ điểm ảnh: điện thoại giữ ít nhất có
  thể, phần còn lại để đứng yên (được vẽ gộp vào nền).
- **Popup phải mượt là ưu tiên số 1:** popup / sheet mở (`aria-modal`) thì nền trời bị **gỡ hẳn** (`display: none`, mọi máy)
  và mọi lớp phủ `position: fixed` bỏ `backdrop-filter`; trong popup nền đặc, không kính (`effects.css`; JS dự phòng trong
  `SkyBackdrop` cho trình duyệt không hiểu `:has`). **Mọi lớp phủ popup mới phải gắn `role="dialog" aria-modal="true"`**
  (DS `Dialog`, `ModalOverlay` đã có sẵn) — thiếu là popup đó vẫn vẽ chung với trời và có thể trống trên điện thoại.
- Thanh điều hướng / header điện thoại không `backdrop-filter` (trời chuyển động phía sau → làm mờ lại mỗi khung hình).

### 2.2b Header trên trang có nền trời

Header trong suốt, nút nằm thẳng trên nền trời: header chung (`AppHeader`, mobile lẫn desktop) ở trang có nền trời bỏ nền / viền;
các màn tự dựng header dùng `PageHeader` không truyền `title` (chỉ cụm nút canh phải) hoặc dòng nút riêng. Nút dùng
`HeaderAction` (`#ui`): điện thoại chỉ icon, desktop icon + chữ, viền tròn nền kính để khỏi chìm vào nền (`iconOnly` khi
chỉ cần icon). Chuông thông báo cùng kiểu viền tròn. Header ghim khi cuộn (chi tiết buổi tập mobile) thì dải ghim ngoài
cùng vẫn có nền để che nội dung trôi bên dưới, còn hàng header bên trong trong suốt.

### 2.3 Màn Danh hiệu: bản tối arcade + bản sáng

Màn Danh hiệu (trang bộ sưu tập desktop + mobile, `BadgeCard`, `BadgeShelf`, `BountyHeroPoster`,
`CollectorLeaderboardTab`) vẽ bằng bảng màu arcade tối viết cứng. Bản sáng không viết lại từng màu mà đi
qua `components/badges/badgeTone.js`:

- `const ts = useBadgeTone()` rồi `style={ts({ … })}` (cả `style={ts(HẰNG)}`). Bản tối `ts` trả nguyên
  object — HTML **y hệt** trước; bản sáng đổi nền / viền / bóng theo bảng NỀN (tím tối → token sáng, nền
  thẻ theo bậc → tông nhạt cùng màu), `color` / `fill` / `stroke` theo bảng CHỮ (trắng → `--text-primary`,
  tím xám → `--text-muted`, màu nhấn → bản đậm hơn cho đọc được trên nền sáng).
- Phần tử có nền màu nhấn (nút, tag gradient) giữ nguyên màu chữ.
- **Thêm màu mới** ở các file này: viết như cũ trong `ts({…})`; màu trung tính mới thì thêm vào bảng
  trong `badgeTone.js`, không thì bản sáng sẽ giữ màu tối.
- Giữ tối ở cả hai chế độ: icon huy hiệu (`BadgeHex`), popup chi tiết / mở khoá (`BadgeDetailModal`,
  `BadgeUnlockModal`) và các popup trong `Badges.jsx` (sắp kệ, sửa châm ngôn).
- `TierBackdrop compact` (thẻ hồ sơ, poster) bản sáng: bỏ bụi sao trắng, cực quang không hoà `screen`.
- **Cùng cơ chế cho màn khác:** phần đổi màu dùng chung ở `utils/tone.js` (`createTone({ surf, text, accentBg, … })`);
  mỗi màn có bảng màu riêng. Hiện có: Danh hiệu (`badgeTone.js`) và các khối navy tối dùng chung `arenaTone.js` — khung
  Bục mùa / Top 3 Elo ở BXH (`SeasonRaceTab`, `CareerEloTab`) và khu đấu trường kèo — tab Sàn kèo ở Trận đấu &
  Kèo + `ArenaChallengeCard` (`components/challenge/arenaTone.js`, `useArenaTone()`; khung bọc ngoài trong suốt ở cả
  hai chế độ, thẻ / khối cao dùng trắng mờ viết thẳng chứ không `var(--surface-card)` — luật kính + giới hạn GPU, §2.2).

### 2.4 Bàn Cờ vua / Cờ tướng: skin viết cứng

Hai bàn cờ (`CoVuaBoard`, `CoTuongBoard`, kéo theo Cờ úp) vẽ theo bản thiết kế "Co Vua" / "Co Tuong" (2026-11-11): mỗi
loại 4 skin chọn được — Cờ vua: **Sinh động** (mặc định) / Huyền bí / Băng giá / Rừng cổ; Cờ tướng: **Sinh động** (mặc định) /
Ngọc bích / Sơn mài / Mực tàu. Bảng màu nằm hết
ở `components/games/chessSkins.js` (`SKINS`, `useSkin` — nhớ theo máy bằng localStorage); khung, thanh người chơi, cột cán
cân, hiệu ứng, màn kết thúc dùng chung ở `ChessStage.jsx` (`ChessStage`, `ChessFx`, `SkinPicker`).

- **Giữ nguyên ở cả hai chế độ sáng / tối** — bàn cờ là một "vật" có màu riêng, không đổi theo token.
- Chỉ mặt bàn, khung và lớp hiệu ứng dùng màu skin; **thanh người chơi, nút, cột Nước đi / Chat quanh bàn vẫn dùng token**.
- Bàn vẽ ở cỡ thiết kế (Cờ vua ô 74px, Cờ tướng 560 × 620) rồi co bằng `transform: scale` cho vừa màn hình (`useFit`).
- Hiệu ứng (`ch*` trong `effects.css`): quân trượt, vệt nước đi, gợn sóng, chớp + mảnh bung + hồn quân khi ăn, hào quang
  quân bị chiếu, chữ CHIẾU!, cột sáng phong cấp, mũi tên gợi ý, sông chảy. Suy từ thế cờ, key theo số nước — không giữ state.
  Bọc trong `data-game-fx` nên máy bật "giảm chuyển động" là tắt hết.
- Thêm skin = thêm một mục vào `SKINS`; không viết hex rải trong component.
- Bản cũ (`fantasyTone.js` + `FantasyFrame.jsx`, 2026-11-10) không còn bàn nào dùng.
- **Phòng chờ** (`WaitingRoom.jsx`, bản "Phòng Chờ v2"): dùng token (`stage.js`) — ngọc lam = sẵn sàng / hành động, vàng =
  chủ phòng / xu. Đếm ngược dùng `gwPop` / `gwRing`.
- **Ô ăn quan kiểu sơn mài** (2026-11-10): cùng ngoại lệ, bảng màu riêng `L` trong `OAnQuanBoard.jsx` (đỏ son, viền vàng,
  sỏi suối, quan ngọc bích). Khung tối bọc quanh bàn cũng dùng `L`. Hiệu ứng `oaqRipple` / `oaqBurst` / `oaqFloat` ở `effects.css`.
  Hình học theo bản 1c (bàn 880 × 340, quan con nhộng, ô Ø96); viên thuốc người chơi + nút phòng nằm trong khung (prop `names` / `note` / `clock` / `actions`).
- **Bàn Bầu cua kiểu chiếu trúc** (bản "Bầu Cua Tôm Cá", 2026-11-11): cùng ngoại lệ, bảng màu riêng `BC` / `COIN` trong
  `BauCuaBoard.jsx` (chiếu trúc viền đỏ, giấy kem, đĩa + bát sứ men lam, xu đồng / bạc / vàng). Sáu linh vật ở
  `BauCuaIcons.jsx` cũng viết cứng màu (dùng chung cho tranh sảnh). Ghế, thanh của mình, nút quanh chiếu vẫn dùng token.
  Bát rung khi chờ mở dùng `bcShake`.
- **Bàn Tiến lên kiểu chiếu cói** (bản "Tien Len", 2026-11-11; mặt chiếu cói thay nỉ xanh 2026-12-05): cùng ngoại lệ, bảng
  màu riêng `TL` trong `TienLenBoard.jsx` — khung phản gỗ (`rim`), chiếu cói vàng rơm có sợi dệt, viền vải đỏ may chỉ, ba dải
  hoa văn đỏ / xanh quanh mép, ô hoa thoi dệt bậc thang giữa bàn (`Chieu`, cỡ theo `mat` của từng bố cục). Chữ nằm thẳng trên
  chiếu dùng `TL.onMat` (nâu đậm); ghế đối thủ và ô của mình (bàn hẹp / ngang) là hộp kính tối. Bàn
  860 × 660 co bằng `useFit`; khung hẹp hơn 560px thì đổi sang bàn 374 × 480 (đối thủ một hàng trên cùng, nút Gợi ý /
  Bỏ lượt / Đánh xuống dưới bàn) — không còn bắt xoay ngang (2026-11-14). Hiệu ứng
  `tlDeal` / `tlFly` / `tlStamp` ở `effects.css` + `chFlash` / `chBurst` khi chặt.
  **Bàn tràn khung** (2026-12-05): 788 × 760 / 374 × 480 chỉ là cỡ tối thiểu — ô bàn dư chiều nào thì mặt bàn nới ra chiều
  đó (`wideAt` / `narrowAt`: ghế trên / hai bên bám mép, khu bài của mình bám đáy), lá không phóng to quá cỡ thiết kế.
- **Khung xoay ngang game bài** (`LandFrame.jsx`): Ba cây, Phỏm, Tiến lên, Xì dách (`LAND_GAMES`) trên điện thoại có nút
  "⟲ Xoay ngang" ở cả phòng online lẫn chơi với máy. Khung phủ kín màn (máy còn dọc thì xoay 90°), bàn vẽ 844 × 390 (prop
  `land`); phòng online thêm nút Phòng mở tấm bên phải (chơi với máy không có chat nên không có nút này). Game có bố cục ngang
  hẹp (`SIDE_GAMES`, hiện chỉ Tiến lên — `LAND_SIDE` 544 × 390): tấm Phòng chơi thành cột 300px có nút ×, ĐẨY bàn sang trái
  (`land="side"`); game khác tấm vẫn phủ mờ đè lên bàn cho tới khi có bố cục hẹp riêng.
- **Bàn Phỏm kiểu chiếu tá lả** (bản "Phỏm · Chiếu tá lả", 2026-11-13): cùng ngoại lệ, bảng màu riêng `PH` trong
  `PhomBoard.jsx` (nỉ lục, viền gỗ chỉ vàng, kính tối trên chiếu). Hai bố cục theo bề rộng khung: rộng 788 × 760 (đối thủ
  trái / trên / phải), khung hẹp hơn 560px thì bàn 374 × 600 (đối thủ một hàng trên cùng); co bằng `useFit`. Nút Ăn / Bốc /
  Đánh / Hạ nằm DƯỚI bàn, dùng token. Hiệu ứng mượn của Tiến lên (`tlFly`, `tlStamp`, `chFlash`, `chBurst`).
- **Phần chung của bàn bài** (`cardTable.jsx`): `Seat` (ảnh + vòng giờ SVG nét liền rút dần + bong bóng chat `bubble`) và `Overlay` (màn kết thúc đè lên bàn) — Tiến
  lên, Phỏm, Xì dách, Ba cây, Bài bịp dùng; game bài khác có bản thiết kế thì ráp từ đây. Mặt bàn / bố cục ghế vẫn là của từng game.
- **Bàn Xì dách · Sòng nhà cái** (bản "Xì dách", 2026-11-14): cùng ngoại lệ, bảng màu `XD` trong `XiDachBoard.jsx` (nỉ lục bầu
  dục, nhà cái trên đỉnh, con bài vòng cung). Rộng 800 × 720 / hẹp 374 × 560. Nút Rút / Dằn / Lật cả bàn DƯỚI bàn, dùng token.
  Hiệu ứng `tlFly` (lá bay từ hộp bài), `gameFlip`, vệt sáng `xdSweep` khi lật, `chBurst` khi hết trận.
- **Bàn Ba cây · Đêm nặn bài** (bản "Ba cây", 2026-11-14): cùng ngoại lệ, bảng màu `BC` trong `BaCayBoard.jsx` (nhung đỏ bầu
  dục viền gỗ chỉ vàng, 8 ghế quanh bàn). Rộng 800 × 560 / hẹp 374 × 400. Ba lá to của mình nằm DƯỚI bàn: kéo góc phải dưới
  để hé (clip-path) hoặc chạm để hé dần. Người thắng đội vương miện, `tlStamp` + `chBurst`.
- **Bàn Bài bịp · Bom 6 dây** (bản "Bài bịp", 2026-11-14): cùng ngoại lệ, bảng màu `BB` + mặt lá Q/K/A/Joker vẽ SVG riêng
  (`FACE`) trong `BaiBipBoard.jsx` (chiếu tím viền gỗ). Rộng 788 × 760 / hẹp 374 × 560. Bị tố thua → lớp phủ lật bài + quả bom
  to 6 dây (màu dây `WIRE_INK`) để cắt. Nút Úp / Tố DƯỚI bàn. Hiệu ứng `tlArc`, `tlStamp`, `bbShake` khi tố, `bbIdle` bom chờ, `bbFlashW` + `bbSmoke` +
  `chBurst` khi nổ, `bbLabel` câu nhận, `bbFall` pháo giấy. Tố xong: lật bài ~1,8 giây rồi mới tới bom (hẹn giờ trên máy).
- **Bàn Bắn tàu** (bản "Bắn tàu", 2026-11-12): cùng ngoại lệ — vùng biển 3 skin chọn được (Hải chiến / Radar / Giấy kẻ ô)
  ở `chessSkins.js` (`SKINS.bantau`, `useSkin('bantau')`, nút `SkinPicker kind="bantau"` nằm trên bàn), tàu 5 loại vẽ SVG
  theo màu skin, nhấn phía mình ngọc `#00B2A9` / phía đối phương cam `#ff7a1a` (hằng `ME` / `FOE` trong `BanTauBoard.jsx`).
  Thẻ hạm đội, thanh trạng thái, nút quanh biển vẫn dùng token. Hai bố cục theo **bề rộng khung** (`useFit(720)`, không
  theo màn hình): rộng — biển đối phương 460 + biển mình 300 + hạm đội; hẹp — một biển + tab Bên kia / Bên mình, chạm ô
  chọn rồi bấm Bắn. Máy tính luôn đủ rộng: cột bàn phòng online ~780px, chơi với máy `BotRoom` cho Bắn tàu cột 960px
  (game khác không tự vẽ khung vẫn 600px); màn xếp tàu bố cục rộng căn giữa theo chiều dọc. Hiệu ứng `bt*` ở `effects.css`, cỡ theo `cqw` của biển (`container-type: inline-size`).
- **Bàn Cờ cá ngựa** (bản "Cờ cá ngựa", 2026-11-12): cùng ngoại lệ — bàn chữ thập 15 × 15 (ô 40px, bàn 600 co bằng
  `useFit`), 3 skin (Cổ điển / Đêm sao / Sơn mài) ở `chessSkins.js` (`SKINS.cangua`, nút `SkinPicker kind="cangua"` trên bàn),
  4 màu phe theo skin. Xúc xắc 3D (CSS `preserve-3d`), quân ngựa SVG. Thẻ người chơi, dòng gợi ý, nút Đổ xúc xắc quanh bàn
  dùng token. Bàn xoay cho màu mình ở góc dưới trái. Hiệu ứng `cn*` ở `effects.css`.
- **Bàn Cờ gánh · Ruộng làng** (bản "Cờ · sinh động", 2026-11-14): cùng ngoại lệ — mặt ruộng lúa, bờ đất + bờ cỏ, quân là
  hai nhân vật SVG (`VILLAGERS` trong `characters.js`), khung qua `ChessStage` (`sk.gem: false`). Bong bóng chat trên thanh
  người chơi và lớp Cận cảnh (`CutScene.jsx`) cũng viết cứng màu. Hiệu ứng `cg*` / `cs*` / `gbPop` ở `effects.css`; phần
  chỉ hiện lúc chạy hiệu ứng để nền opacity 0 nên "giảm chuyển động" không sót gì. Nhảy / nhún ở đây là ngoại lệ có chủ
  đích của §6 (chỉ trên bàn chơi, không dùng cho UI app).
- **Bàn Cờ vây · Bàn gỗ** (bản "Cờ vây · Bàn gỗ", 2026-12-09, thay Vây sao): cùng ngoại lệ — bảng màu `WOOD` trong
  `CoVayBoard.jsx` (mặt gỗ vân, đường kẻ nâu đậm, quân đá Đen / Trắng có bóng, nước vừa đi có vòng màu ngược, đất lúc đếm là ô
  vuông nhỏ). Toạ độ chuẩn cờ vây: cột A–T bỏ chữ I, hàng đếm từ dưới. Bàn vẽ đúng cỡ px theo ô bàn như Cờ lật: rộng thì cột
  thẻ người chơi 240px bên trái (Bắt được · Vùng · cán cân ước điểm + dòng tóm luật) và toạ độ bốn cạnh; hẹp thì thanh cao
  54px trên / dưới, toạ độ cạnh trên + trái. Màn kết thúc (`OverScreen` của ChessStage) và Cận cảnh co theo bàn từ cỡ 588.
  Thẻ, nút (Đặt quân kèm toạ độ đang ngắm), bảng điểm dùng token. Hiệu ứng `cv*` / `csSwirl` / `csCore`.
- **Bàn Domino · Bàn gỗ quán nước** (bản "Giao diện 6 game", 2026-12-05): cùng ngoại lệ, bảng màu `DM` trong `DominoBoard.jsx`
  (mặt bàn gỗ viền tối, quân ngà chấm đen / đỏ, nọc lưng xanh). Máy tính: đối thủ ngồi trái / trên / phải bàn; điện thoại và
  người xem: đối thủ một hàng trên bàn. Con đôi nằm dọc trên dây, hai mốc đầu dây viền ngọc nét đứt, quân trên tay dựng đứng.
  Thanh của mình + nút Nối đầu / Bốc nọc dưới bàn dùng token.
- **Bàn Lô tô · Gánh hội chợ** (cùng bản): cùng ngoại lệ, bảng màu `LT` trong `LoToBoard.jsx` (gánh tối, mái bạt sọc đỏ, dây đèn
  chỉ trên máy tính, thẻ số gỗ, tờ dò giấy viền đỏ — số đã xướng khoanh bút đỏ, hàng đủ xanh lá, hàng chờ vàng nét đứt). Chữ
  trong gánh viết cứng màu sáng vì nền gánh tối ở cả hai chế độ. Nút `k/90` đổi chỗ tờ dò ↔ bảng 90 số (người xem chỉ có bảng).
- **Bàn Cờ X-O · Bảng phấn** (cùng bản): cùng ngoại lệ, bảng màu `XO` trong `XoBoard.jsx` (khung gỗ, mặt bảng xanh `#2A4B3F`,
  kẻ ô nét phấn hơi cong, X phấn cam / O phấn xanh, máng phấn dưới khung). Bàn lồng: bàn con được đánh viền phấn vàng. Hết ván
  có màn kết thúc phủ mặt bảng (chữ phấn to + nút của phòng + "Xem bàn cờ"). Thanh giờ / chữ dưới bàn dùng token.
- **Bàn Cờ lật · Bàn quốc tế** (bản "Cờ lật · Bàn quốc tế", 2026-12-06): cùng ngoại lệ, bảng màu `CL` trong `CoLatBoard.jsx`
  (khung đen in toạ độ a–h / 1–8, nỉ xanh kẻ ô đen, 4 chấm mốc, quân hai mặt — mép dưới lộ màu mặt kia, xem trước nước
  đi bằng vòng vàng). Bàn SVG phóng to theo ô bàn tới 860px (không chặn ở cỡ thiết kế); chọn bố cục cho bàn to hơn:
  cột người chơi 240px bên trái (thẻ: quân, tên, số quân, đồng hồ + cán cân đen / trắng) hoặc thanh trên / dưới.
  Đồng hồ: người tới lượt nền sáng viền ngọc, dưới 20 giây / hết giờ đỏ. Thẻ người chơi dùng token.
- **Skin "Sinh động" Cờ vua / Cờ tướng** (cùng bản, 2026-11-14): quân là ảnh nhân vật (`CHESS_ART` Mặt Trời / Mặt Trăng,
  `XIANGQI_ART` Đỏ / Đen — `characters.js`), đầu quân nhô lên ô / điểm phía trên (bàn không cắt tràn, ảnh không bắt chuột).
  Cờ vua ô chuyển màu theo hàng (`L` / `D` là hàm); Cờ tướng mặt gỗ + dòng nước sông (`water`). Quân úp Cờ úp vẫn quân
  tròn. Nhãn nổi trên ô (`ChessFx pills`: Nhập thành · Thăng cấp / Hồi sinh · qua sông), lồng chiếu bí (`MateCage`, màn
  kết thúc hiện trễ `overDelay`), cảnh đấu / thăng cấp khi bật Cận cảnh (`du*` / `rise*` / `mt*` trong `effects.css`).
  Điện thoại: phòng các game này thay cột tab dưới bàn bằng thanh nhắn (`RoomChat dock`) + tấm trượt "Phòng" (Dialog sheet).
- **Khay biểu cảm chat** (`RoomChat`, mọi game, 2026-12-06): nút mặt cười mở khay gồm 8 sticker SVG (lưới 4 cột) + bộ emoji
  chung `EMOJI` (40 cái, lưới 8 cột, kẻ vạch ngăn), khay cao tối đa 240px tự cuộn. Bấm emoji là gửi luôn như sticker; tin chỉ
  gồm 1 emoji trong bộ hiện to 40px, không bong bóng (emoji gõ từ bàn phím vẫn là tin chữ thường).
- **Lá bài dùng chung** (`PlayingCard.jsx`, theo bản "Tien Len"): mặt ngà + lưng sọc đỏ, bảng màu `CARD` (`stage.js`) viết cứng, giữ
  nguyên ở sáng / tối. Tiến lên, Xì dách, Phỏm, Ba cây dùng chung `Card` (cỡ `w`; ≥ 56px in góc, nhỏ hơn in giữa) / `CardFace`;
  Phỏm, Ba cây truyền `faces` = `RANK_FACES` của `phom.js` (hạng 0 là A). Lá J / Q / K từ 56px có hình người hai đầu (bản
  "Lá J Q K vẽ hình", 2026-12-05: Bồi cầm giáo, Đầm cầm hoa, Già cầm kiếm; chất đỏ áo đỏ, chất đen áo xanh than) — chuỗi SVG
  cố định `FIGURES` trong file, lá nhỏ hơn vẫn in chữ. Bài bịp (bộ Q/K/A/Joker) vẽ riêng theo bản thiết kế.
  Viền chọn / nhãn lá ăn vẫn dùng token. Đổi kiểu lá = sửa một file này.
- **Mục Trò chơi (sảnh, BXH, phòng)** theo bản "Tro choi - Redesign" 1a / 1c / 3a: kiểu chung ở `components/games/stage.js`
  (`G`, `card`, `chip`, `seg`, `btn`, `tab`, `over`…) — **dùng token**, nền là theme chung (sáng / tối / sky). Header app ẩn ở
  `games` / `gameRoom`, trang tự có tiêu đề + tab gạch chân. Thẻ game ở sảnh rê chuột nhấc nhẹ (`.game-card` trong `effects.css`).
  Sảnh **mobile** theo bản "Sảnh · mobile" (2026-11-12): đầu trang = tiêu đề | nút mã phòng 44px (bấm mới hiện ô nhập) + viên ví;
  dải "Ván đang dở" một hàng; thẻ game 2 cột một chạm → sheet `GameSheet` (mô tả, thành tích, phòng đang mở của game đó,
  Cách chơi / Chơi với máy / Tạo phòng). Những phần bản thiết kế không vẽ vẫn giữ: 3 tab, ô tìm, Phòng đang mở (chỉ khi có phòng), Top tháng.
  Sảnh **desktop** theo bản "Sảnh · 1 · Hai cột — game là chính" (2026-11-15): thẻ Ván đang dở chạy hết bề ngang, dưới là lưới
  game | cột phải 320px (Phòng đang mở + Top tháng). Trang `games` có nền trời chung (`sky.liteRoutes`) nên thẻ là kính mờ.
  Nút / khung trong `stage.js` có vệt sáng mép trên, `btn('primary')` đổ sáng + quầng ngọc lam, `chip` đang chọn có quầng.

## 3. Typography

```
--font-display  Barlow          tiêu đề, số liệu lớn (StatCard), số ngày
--font-sans     IBM Plex Sans   toàn bộ UI (body 14px ở console)
--font-mono     IBM Plex Mono   MỌI mã, SĐT, giờ, ngày, số tiền, số lượng
```

Role: `--type-h2` (tên trang) · `--type-h3` (tên sân, tên người) · `--type-label` (tên người, nhãn)
· `--type-body` · `--type-caption` (chú thích muted) · `--type-mono` · `--type-overline` (header bảng).
Chip nhỏ: `600 10–11px/1 var(--font-sans)`, padding `4–6px 8–9px`, `border-radius:99px`.

**Luật mono không được vi phạm:** số tiền, mã CLB, SĐT, giờ, ngày, số lượng **luôn** mono và
**không bao giờ rút gọn**.

## 4. Spacing, radius, elevation

```
gap grid nội dung   16px         gap thẻ nhỏ   9–12px
padding main        20px 22px 60px
padding thẻ         14–18px      padding 0 khi thẻ chứa bảng/DataTable
radius control      6px          radius thẻ 9–10px      pill 99px
control cao         36px (sm 30–32px)                   ô sân min-height 60px
sidebar 248px       header ≥60px                        max-width nội dung 1440px
shadow-xs thẻ nghỉ  shadow-sm panel                     overlay dialog/toast
```

## 5. Khung app

```
┌─────────────┬──────────────────────────────────────────┐
│ sidebar     │ header (min-height 60, padding 11px 22px)│
│ 248px       ├──────────────────────────────────────────┤
│ surface-nav │ main: overflow-y auto, 20px 22px 60px    │
│             │   nội dung: max-width 1440, grid gap 16  │
└─────────────┴──────────────────────────────────────────┘
```

Root: `display:flex; height:100vh; overflow:hidden`. `html,body{margin:0;height:100%;overflow:hidden}`.

- **Switcher CLB nằm trong sidebar**, không nằm ở header — để header không tràn dưới 1390px.
- **Select "Xem như: <vai>"** nằm ở hàng full-width dưới header, cùng icon `shield` và một câu
  mô tả quyền của vai đó.
- Cụm phải của header phải `flex:1 1 auto; min-width:0; flex-wrap:wrap` — **đừng** dùng `flex:0 0 auto`.

## 6. Motion

`cubic-bezier(.2,.8,.2,1)` cho mọi thứ: 90ms press · 140ms hover/focus · 200ms tab & switch ·
260ms sheet · 320ms progress. Dialog: 8px rise + fade. Toast: fade, tự tắt **2600ms**.
Không bounce, không spring. Tôn trọng `prefers-reduced-motion` (token về 0ms — đã có sẵn).

## 7. Copywriting (bắt buộc giữ)

- Tiếng Việt. **Không dấu chấm than, không emoji, không "Oops".**
- Nút là **động từ**: "Mở điểm danh", "Xong trận", "Gửi lời mời", "Bỏ ghép", "Thu nợ".
- Mỗi con số đi kèm câu giải thích nguồn: *"250.000 ÷ 5 buổi của Cố định Chủ nhật"*.
- Toast nói **kết quả + hệ quả**: *"Đã gửi lời mời tới 0910000411 — ai nhận và tạo tài khoản sẽ tự
  ghép vào Vân Anh"*.
- Trạng thái rỗng = **sự thật + việc cần làm**, không phải minh hoạ.
- Copy trong handoff `02-screens-ui-spec.md` là **chốt** — đừng dịch lại, đừng "viết hay hơn".
- **Bảng dữ liệu & console dispatch:** Ưu tiên dùng nhãn thể thao quốc tế hoặc từ viết tắt súc tích (`W-L`, `Win Rate`, `Tier`, `Form`, `+/- Elo`, `#`) cho tiêu đề cột và chip chỉ số, tránh dùng từ tiếng Việt nhiều âm tiết làm tràn chữ hoặc ngắt dòng đôi làm vỡ cấu trúc bảng. Header bảng phải có `white-space: nowrap`.

## 8. Responsive & Mobile Shell (≤ 768px)

Thiết kế gốc cho desktop ≥1280px (density dispatch console) với grid `auto-fit/minmax` co giãn tới 768px.
Bản mobile áp dụng cho màn hình ≤768px với **ngưỡng duy nhất: `useMobile(768)`**. Không thêm breakpoint thứ hai.

### 8.1 Khung điều hướng mobile
- **Sidebar 248px bị gỡ hoàn toàn** ở mobile. Điều hướng chuyển sang: Mobile Header trên + Footer Nav 5 slot dưới + Sheet "Thêm" (N1).
- **Mobile Header:** sticky, `min-height 60px`, `padding 16px 18px`, `background: var(--surface-nav)`, `border-bottom: 1px solid var(--border-nav)`. Trái là tên trang + subtitle mono cho ngày/giờ/CLB; phải là **tối đa một** hành động primary + nút đổi theme.
- **Switcher CLB không nằm ở header mobile** — đặt trong màn Hồ sơ (`/ca-nhan`) và cuối sheet Thêm.
- **Nội dung:** 1 cột, `padding 14px`, `padding-bottom 80px` để không bị footer nav che. Mọi grid desktop `minmax(320–420px, 1fr)` chuyển về `minmax(0, 1fr)` — **không phải** `1fr` trần (xem §8.4).
- **Thanh footer nav (5 slot):**
  - `background: var(--surface-nav)` · `border-top: 1px solid var(--border-nav)` · `display: grid; grid-template-columns: repeat(5, 1fr)`.
  - `padding: 10px 0 16px` (cộng thêm `env(safe-area-inset-bottom)`).
  - Slot 1–4 phân bổ theo cờ quyền `can(role, 'money')` qua hàm thuần `footerSlots(role)`:
    - Có cờ `money` (`owner`, `treasurer`): Trang chủ (`/`) · Buổi tập (`/buoi-tap`) · Công nợ (`/cong-no`) · BXH (`/bang-xep-hang`) · Thêm.
    - Không có cờ `money` (`member`): Trang chủ (`/`) · Buổi tập (`/buoi-tap`) · BXH (`/bang-xep-hang`) · Hồ sơ (`/ca-nhan`) · Thêm.
  - Slot 5 luôn là **Thêm**. Chạm slot đang active: cuộn mượt lên đầu trang; chạm slot khác: điều hướng.
- **Sheet "Thêm" (N1):**
  - Dùng `<Dialog sheet>` với `var(--radius-sheet)` 18px, tay nắm `var(--border-default)`, nền `var(--surface-card)`, scrim `var(--surface-scrim)`.
  - **Ẩn trên mobile** các trang trong `app.json → ui.mobileHidden` (hiện tại: Tổng quan CLB, Lịch
    tháng, Giải đấu, Công nợ, Sổ quỹ). Chỉ ẩn khỏi sheet — link trong app vẫn mở được trang. Nhóm hết
    mục thì ẩn cả nhóm (nhóm **Tiền** hiện không còn).
  - Giữ đúng nhóm chức năng (trừ mục bị ẩn ở trên):
    - **Tiền:** Công nợ (khi không ở slot) · Sổ quỹ (`/so-quy`).
    - **Người và lịch:** Thành viên (`/thanh-vien`) · Chia sân (`/chia-san`, nhảy thẳng buổi khả dụng) · Lịch tháng (`/lich-thang`) · Lịch cố định (`/lich-co-dinh`) · Hồ sơ của tôi (`/ca-nhan`).
    - **Hệ thống:** Cài đặt (`/cai-dat`) · Giao diện (`/giao-dien` — sáng / tối, hiệu ứng nền trời) · Sơ đồ dữ liệu (`/so-do-du-lieu`).
  - Switcher CLB dán ở cuối sheet (thẻ viền dashed 56px).

### 8.2 Density "Driver App" (bắt buộc)
- Hit target ≥ **48px**; hành động primary **56px**; body **≥ 16px**.
- Chip/pill: cao ≥ 32px, `padding 8px 12px`, `border-radius 999px`.
- Bảng desktop **không** thu nhỏ chữ để vừa màn hình. Chuyển thành `CardList`: một dòng bảng = một thẻ hai tầng (tầng 1 định danh, tầng 2 số liệu mono/meta). Ngoại lệ duy nhất được cuộn ngang là **ma trận đối đầu H2H** (5×5, cột tên dán trái).
- Modal desktop → **bottom sheet** (`<Dialog sheet>` với nút CTA dán đáy sheet).
- Thanh tab nhiều mục dùng `TabTrack` cuộn ngang (`overflow-x: auto`, ẩn thanh cuộn).

### 8.3 Bảng quy đổi CSS token (CẤM hard-code hex)
Mọi màu từ handoff mobile phải ánh xạ sang CSS variables của app:
- Nền trang: `var(--surface-page)` · Header/nav: `var(--surface-nav)` · Nav active: `var(--surface-nav-active)`
- Nền thẻ: `var(--surface-card)` · Nền lõm: `var(--surface-inset)` · Ô nhập: `var(--field-bg)`
- Nút ghost: `var(--surface-raised)` / `var(--action-secondary-bg)`
- Viền mặc định: `var(--border-subtle)` · Viền control: `var(--border-default)` · Viền đang chọn: `var(--border-focus-color)`
- Nút primary: `var(--action-primary-bg)`
- Nút primary xanh lá (Chốt buổi): `var(--action-success-bg)` và `var(--action-success-border)`
- Trạng thái: delivered `var(--status-delivered-fg)`, delayed `var(--status-delayed-fg)`, incident `var(--status-incident-fg)`, transit `var(--status-transit-fg)`.

### 8.4 🚨 Tên dài không được đẩy lệch màn hình (bắt buộc)

> Lỗi "tên dài đẩy lệch màn hình mobile" đã bị "sửa" 4 lần (20/9 → 24/9) bằng cách đổi qua lại
> giữa hai nửa giải pháp, lần nào cũng quay lại. Đọc hết mục này trước khi đụng vào chỗ hiện tên.

**Cách duy nhất được dùng — đủ cả hai vế:**

1. Tên hiện **đủ**, cắt bằng CSS: `minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis',
   whiteSpace: 'nowrap'`, kèm `title={name}` để xem tên trọn vẹn.
2. **Mọi tầng bọc** từ dòng tên lên tới gốc trang phải cho phép co:
   - Lưới: cột viết `minmax(0, 1fr)` — **cấm** `1fr` trần, `'1fr 1fr'`, `repeat(n, 1fr)`,
     `'40px 1fr auto'`. Lưới xếp dọc chỉ có `gap` (không khai cột) mà bọc tên cũng phải thêm
     `gridTemplateColumns: 'minmax(0, 1fr)'` — không khai cột tức là cột `auto`, hỏng y hệt.
   - Flex item chứa tên: `minWidth: 0`.
   - Không đặt `flexShrink: 0` lên phần tử có tên `nowrap`. Muốn con số không bị cắt thì tách hai
     span: tên co được + ellipsis, số `flexShrink: 0` (mẫu: thẻ "Sắp trao" ở `SeasonRaceTab.jsx`).

**Vì sao `1fr` trần gây tràn:** `1fr` = `minmax(auto, 1fr)`. Phần `auto` bắt cột không được hẹp
hơn độ rộng tối thiểu của nội dung — với tên `nowrap` thì đó là **cả cái tên**. Cột phình ra, đẩy
cả thẻ qua mép màn hình, `ellipsis` không có cơ hội cắt. Chỉ cần **một** tầng bọc dùng cột auto là
đủ hỏng, dù các tầng dưới đã `minWidth: 0` đầy đủ.

**Cấm:**

- Dùng `shortName()` (cắt tên trong JS) để chữa tràn. Nó chỉ che lỗi: tên ngắn đi nên cột không
  phình, nhưng gốc vẫn nằm đó — người sau thấy tên bị cắt cứng sẽ gỡ đi và lỗi quay lại (đúng
  chuyện đã xảy ra ngày 21/9 và 24/9).
- Sửa test chống tràn cho xanh trong cùng commit với việc gỡ phần chặn (commit `6c222e9` ngày
  24/9 đã làm vậy). Test đỏ thì dừng và hỏi user — `RULES.md` §5.

**Ngoại lệ:** lưới mà ô chắc chắn không chứa chữ dài (chỉ icon, số cố định) được giữ `fr` trần nếu
ghi `// layout-ok: <lý do>` cuối dòng. Giống `// i18n-ok`: test tin tuyệt đối vào dấu này, đừng rải bừa.

**Gác tự động:** `src/__tests__/smoke/layout_overflow.test.js` quét `src/` và cấm `fr` trần mới.
Nợ cũ (116 chỗ / 39 file tại 2026-10-03, kể cả lớp tiện ích `.mobile-grid-1col` trong
`tokens/base.css`) nằm trong `KNOWN_DEBT`, chỉ được giảm. Test chỉ thấy giá trị cột viết dạng
chuỗi: **không** thấy lưới không khai cột, giá trị ghép từ biến số, và không đo layout thật — vẫn
phải tự thử một tên dài (~30 ký tự) trên màn 375px.


## 9. Khi cần một thứ chưa có

Thứ tự bắt buộc:

1. Có component TDMS nào cùng vai trò chưa? (29 component — xem `src/ds/index.js` cuối file)
2. Ghép được từ component có sẵn không? (`Card` + `DataTable` + `Tag`…)
3. CSS thuần với token có sẵn giải quyết được không?
4. Chỉ khi hết ba bước trên mới viết component mới — và viết bằng token, không hard-code màu.

**Không thêm dependency UI mới** (không styled-components, không Tailwind, không MUI). CSS của app
là inline style dùng `var(--*)` giống DS, đúng như prototype.
