// Đăng ký: email + mật khẩu BẮT BUỘC. EMAIL LÀ TÊN ĐĂNG NHẬP — form không hỏi username nữa,
// `profiles.username` do trigger `handle_new_user` tự sinh từ phần trước dấu @ (0010).
// Không gửi email xác thực, không OTP — tạo xong là vào được luôn.

import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button, Input, Select } from '#ds'
import { BirthdayInput } from '#ui'
import AuthLayout from '#components/layout/AuthLayout.jsx'
import { useAuth } from '#contexts/AuthContext.jsx'
import { genderTxt } from '#lib/money.js'
import { t } from '#i18n'
import cfg from '#config/app.js'

const EMPTY = {
  email: '', password: '', password2: '',
  name: '', nick: '', phone: '', gender: 'nam', level: cfg.levelsDefault[1], birthday: '',
}

export default function Register() {
  const { signUp } = useAuth()
  const navigate = useNavigate()
  const [f, setF] = useState(EMPTY)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    setErr('')
    if (!f.email.trim() || !f.password) return setErr(t('auth.errRequired'))
    if (f.password.length < 6) return setErr(t('auth.errPasswordShort'))
    if (f.password !== f.password2) return setErr(t('auth.errPasswordMismatch'))
    if (f.birthday === null) return setErr(t('auth.errBirthday'))

    setBusy(true)
    try {
      await signUp(f)
      navigate('/clb', { replace: true })
    } catch (ex) {
      setErr(ex.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title={t('auth.registerTitle')}
      sub={t('auth.registerSub')}
      footer={<Link to="/dang-nhap" style={{ color: '#fff' }}>{t('auth.toLogin')}</Link>}
    >
      <form onSubmit={submit} style={{ display: 'grid', gap: 13 }}>
        <Input label={t('auth.fEmail')} type="email" value={f.email} onChange={set('email')}
          autoComplete="email" autoFocus />

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Input label={t('auth.fPassword')} type="password" value={f.password} onChange={set('password')}
            autoComplete="new-password" />
          <Input label={t('auth.fPassword2')} type="password" value={f.password2} onChange={set('password2')}
            autoComplete="new-password" />
        </div>

        <div style={S.divider}>{t('auth.optional')}</div>

        <Input label={t('auth.fName')} value={f.name} onChange={set('name')} autoComplete="name" />
        {/* Tên gọi = tên hiển thị. Vào CLB thì `club_members.name` lấy từ đây, `full_name` lấy
            từ ô Tên đầy đủ ở trên — hai tên khớp nhau giữa tài khoản và CLB. */}
        <Input label={t('auth.fNick')} value={f.nick} onChange={set('nick')}
          hint={t('auth.fNickHint')} />
        <Input label={t('auth.fPhone')} mono value={f.phone} onChange={set('phone')}
          autoComplete="tel" hint={t('auth.fPhoneOptional')} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Select label={t('auth.fGender')} value={f.gender} onChange={set('gender')}
            options={cfg.genders.map((g) => ({ value: g, label: genderTxt(g) }))} />
          <Select label={t('auth.fLevel')} value={f.level} onChange={set('level')}
            options={cfg.levelsDefault.map((l) => ({ value: l, label: l }))} />
        </div>
        {/* Ngày sinh → `profiles.birthday` → `club_members.birthday` khi được duyệt vào CLB (0115). */}
        <BirthdayInput label={t('auth.fBirthday')} hint={t('auth.fBirthdayHint')} value={f.birthday}
          onChange={(v) => setF((x) => ({ ...x, birthday: v }))} />

        {err && <Alert tone="danger">{err}</Alert>}

        <Button type="submit" variant="primary" size="lg" block icon="user-round-plus"
          loading={busy} disabled={busy}>
          {t('auth.doRegister')}
        </Button>
      </form>
    </AuthLayout>
  )
}

const S = {
  divider: {
    display: 'flex', alignItems: 'center', gap: 10, margin: '2px 0',
    font: 'var(--type-overline)', textTransform: 'uppercase',
    letterSpacing: 'var(--tracking-caps)', color: 'var(--text-muted)',
  },
}
