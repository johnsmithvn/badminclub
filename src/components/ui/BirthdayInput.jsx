// Ô ngày sinh dạng gõ 'dd/mm/yyyy' (kiểu Việt Nam), thay <input type="date">: lịch hệ thống
// phải lùi từng tháng/năm mới tới năm sinh, và hiển thị theo locale máy (mm/dd ở máy tiếng Anh).
// Gõ số liền là được, dấu '/' tự chèn; bàn phím số trên điện thoại (inputMode numeric).
//
// value / onChange dùng 'YYYY-MM-DD' như cột `birthday`:
//   ''   = để trống (hợp lệ, ngày sinh không bắt buộc)
//   null = đang gõ dở hoặc sai ngày → chỗ gọi phải CHẶN lưu, đừng ghi null xuống DB.

import { useState } from 'react'
import { Input } from '#ds'
import { dmyToIso, isoToDmy, maskDmy } from '#lib/birthday.js'
import { todayISO } from '#utils/dates.js'
import { t } from '#i18n'

export function BirthdayInput({ label, hint, value, onChange }) {
  const [text, setText] = useState(() => isoToDmy(value))
  const [shown, setShown] = useState(value)
  const [touched, setTouched] = useState(false)
  // Giá trị đổi từ ngoài (nạp hồ sơ xong, mở form khác) → hiện lại. Không đè chữ đang gõ dở
  // (lúc đó value = null do chính ô này báo lên).
  if (value !== shown) {
    setShown(value)
    if (value !== null && value !== dmyToIso(text, todayISO())) setText(isoToDmy(value))
  }
  const iso = dmyToIso(text, todayISO())
  const bad = iso === null && (touched || text.length === 10)

  // onBlur đặt ở lớp bọc: truyền thẳng vào <Input> sẽ đè onBlur nội bộ của nó và vòng focus không tắt.
  return (
    <div style={{ minWidth: 0 }} onBlur={() => setTouched(true)}>
      <Input label={label} mono value={text} inputMode="numeric" autoComplete="bday" maxLength={10}
        placeholder={t('auth.fBirthdayPh')}
        hint={hint} error={bad ? t('auth.errBirthday') : undefined}
        onChange={(e) => {
          const s = maskDmy(e.target.value)
          setText(s)
          onChange(dmyToIso(s, todayISO()))
        }} />
    </div>
  )
}
