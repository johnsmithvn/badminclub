// Sidebar: logo + mã CLB · switcher CLB · nav theo quyền · footer user.
// Switcher CLB nằm TRONG sidebar (không ở header) để header không tràn dưới 1390px — xem DESIGN.md §5.

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar, Icon, SidebarNav } from '#ds'
import { useApp } from '#contexts/AppContext.jsx'
import { useAuth } from '#contexts/AuthContext.jsx'
import { useTheme } from '#contexts/ThemeContext.jsx'
import { PUBLIC_PATHS, pathOf } from '#routes'
import { allowedRoutes, roleName, can } from '#lib/roles.js'
import { clubDebtCounts, monthSessions, myDebtCounts } from '#lib/money.js'
import { t } from '#i18n'
import cfg from '#config/app.js'

/** Cấu trúc nav: value = route key, section = nhãn nhóm. Nhãn lấy từ i18n. */
const NAV = [
  { value: 'home', icon: 'layout-dashboard' },
  { section: 'ops' },
  { value: 'overview', icon: 'building-2' },
  { value: 'calendar', icon: 'calendar-days' },
  { value: 'sessions', icon: 'clipboard-check', badge: 'unclosedSessions' },
  { value: 'matches', icon: 'history', badge: 'pendingChallenges' },
  { value: 'leaderboard', icon: 'trophy' },
  { value: 'tournaments', icon: 'medal' },
  { value: 'library', icon: 'book-open' },
  { value: 'games', icon: 'gamepad-2' },
  { value: 'badges', icon: 'award' },
  { value: 'members', icon: 'users' },
  { section: 'money' },
  { value: 'debts', icon: 'clock-alert', badge: 'debtPending', alert: 'hasDebt' },
  { value: 'fund', icon: 'wallet' },
  { section: 'account' },
  { value: 'profile', icon: 'user-round' },
  { value: 'settings', icon: 'settings', badge: 'pendingJoins' },
  { value: 'theme', icon: 'sparkles' },
]

export default function Sidebar({ route }) {
  const { db } = useApp()
  const { clubs: myClubs, activeClub, setActiveClub, profile, signOut } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const [menu, setMenu] = useState(false)
  const [clubMenu, setClubMenu] = useState(false)
  const role = db.viewAs || 'owner'

  const clubName = db.club.name
  const clubCode = db.club.code
  const clubValue = activeClub ? activeClub.id : ''

  const currentMember = (db.members || []).find((m) => m.userId === db.currentUserId)
  const meName = (currentMember && currentMember.name) || (profile && (profile.nick || profile.name)) || t('common.unknown')

  const canMoney = can(role, 'money')
  const debtCounts = canMoney ? clubDebtCounts(db, db.month) : myDebtCounts(db, db.month)
  const totalDebtPending = debtCounts.total

  const myMemId = currentMember?.id || null
  const pendingChallenges = (db.challenges || []).filter((c) => {
    if (c.status !== 'pending') return false
    if (myMemId) {
      return (c.teamB || []).includes(myMemId) || (c.teamA || []).includes(myMemId)
    }
    return true
  }).length

  const counts = {
    unclosedSessions: monthSessions(db, db.month).filter((s) => s.status !== 'closed').length,
    pendingChallenges: pendingChallenges > 0 ? pendingChallenges : null,
    debtPending: totalDebtPending,
    pendingJoins: (db.joinRequests || []).length,
  }
  const flags = { hasDebt: totalDebtPending > 0 }

  const built = NAV.map((it) =>
    it.section
      ? { section: t('nav.section.' + it.section) }
      : {
          value: it.value,
          label: t('nav.' + it.value),
          icon: it.icon,
          count: it.badge ? counts[it.badge] : undefined,
          alert: it.alert ? flags[it.alert] : undefined,
        }
  )
  // Ẩn mục vai hiện tại không được vào; section rỗng cũng ẩn.
  // games/gameRoom chỉ hiện cho vai có flag 'games' (owner).
  const ok = allowedRoutes(role)
  const showGames = can(role, 'games')
  let items = built
  const keep = built.filter((it) => {
    if (it.section) return true
    if ((it.value === 'games' || it.value === 'gameRoom') && !showGames) return false
    if (ok && ok.indexOf(it.value) < 0) return false
    return true
  })
  items = keep.filter((it, i) => !it.section || (keep[i + 1] && !keep[i + 1].section))

  return (
    <nav style={S.nav}>
      <div style={{ position: 'relative' }}>
        <button
          type="button"
          style={{
            ...S.head,
            width: '100%',
            border: 'none',
            borderBottom: '1px solid var(--border-nav)',
            background: clubMenu ? 'rgba(255,255,255,0.06)' : 'transparent',
            cursor: 'pointer',
            textAlign: 'left',
            transition: 'background 0.15s ease',
          }}
          onClick={() => setClubMenu((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={clubMenu}
        >
          {db.club.avatarUrl ? (
            <Avatar name={clubName} src={db.club.avatarUrl} size={30} square style={{ flexShrink: 0 }} />
          ) : (
            <div style={S.logo}><Icon name="volleyball" size={18} /></div>
          )}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={S.clubName}>{clubName}</div>
            <div style={S.clubCode}>{t('shell.clubPrefix') + clubCode}</div>
          </div>
          <Icon
            name="chevrons-up-down"
            size={16}
            style={{
              color: 'rgba(255,255,255,.5)',
              transform: clubMenu ? 'rotate(180deg)' : 'none',
              transition: 'transform 0.2s ease',
              flexShrink: 0,
            }}
          />
        </button>

        {clubMenu && <div style={S.scrim} onClick={() => setClubMenu(false)} />}
        {clubMenu && (
          <div style={S.clubPopover} role="menu">
            <div style={S.clubPopoverHeader}>
              {t('shell.myClubs')}
            </div>
            <div style={{ display: 'grid', gap: 2, maxHeight: 220, overflowY: 'auto' }}>
              {myClubs.map((c) => {
                const isCurrent = c.id === clubValue
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="menuitem"
                    style={{
                      ...S.clubItem,
                      background: isCurrent ? 'var(--surface-accent-soft)' : 'transparent',
                      color: isCurrent ? 'var(--teal-700)' : 'var(--text-primary)',
                      fontWeight: isCurrent ? 600 : 400,
                    }}
                    onClick={() => {
                      setClubMenu(false)
                      if (!isCurrent) {
                        setActiveClub(c.id)
                        navigate('/')
                      }
                    }}
                  >
                    <div style={{
                      width: 24, height: 24, borderRadius: 6,
                      background: isCurrent ? 'var(--teal-500)' : 'var(--surface-sunken)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: isCurrent ? '#04302C' : 'var(--text-secondary)',
                      fontSize: 11, fontWeight: 700, flexShrink: 0,
                    }}>
                      {c.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                      <div style={{ fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {c.name}
                      </div>
                      {c.code && (
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                          {c.code}
                        </div>
                      )}
                    </div>
                    {isCurrent && <Icon name="check" size={15} style={{ color: 'var(--teal-600)', flexShrink: 0 }} />}
                  </button>
                )
              })}
            </div>
            <div style={{ height: 1, background: 'var(--border-subtle)', margin: '4px 0' }} />
            <button
              type="button"
              role="menuitem"
              style={S.clubItem}
              onClick={() => {
                setClubMenu(false)
                navigate(PUBLIC_PATHS.clubs)
              }}
            >
              <Icon name="layout-grid" size={15} style={{ color: 'var(--text-muted)' }} />
              <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                {t('shell.backToClubs')}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Cửa sổ thấp thì menu vẫn cuộn được, nhưng thanh cuộn mảnh + màu chìm theo nền (không dùng thanh xám mặc định của Windows). */}
      <div style={{ padding: '8px 10px 8px 6px', flex: 1, overflowY: 'auto', scrollbarWidth: 'thin', scrollbarColor: 'color-mix(in srgb, currentColor 22%, transparent) transparent' }}>
        <SidebarNav
          items={items}
          value={route === 'session' ? 'sessions' : route === 'tournament' || route === 'tournamentBracket' || route === 'tournamentFlow' ? 'tournaments' : route === 'libraryPost' ? 'library' : route === 'gameRoom' ? 'games' : route}
          onChange={(v) => {
            navigate(pathOf(v, v === 'session' ? db.sessionId : undefined))
          }}
          style={{ background: 'transparent', border: 0, width: '100%' }}
        />
      </div>

      <div style={S.foot}>
        {/* Nền bắt click ra ngoài để đóng menu — rẻ hơn listener trên document và tự dọn theo render. */}
        {menu && <div style={S.scrim} onClick={() => setMenu(false)} />}
        {menu && (
          <div style={S.menu} role="menu">
            <button type="button" role="menuitem" style={S.item}
              onClick={() => { toggleTheme(); setMenu(false) }}>
              <Icon name={isDark ? 'sun' : 'moon'} size={16} />
              {isDark ? t('common.themeLight') : t('common.themeDark')}
            </button>
            <button type="button" role="menuitem" style={S.item}
              onClick={() => { setMenu(false); navigate(PUBLIC_PATHS.clubs) }}>
              <Icon name="building-2" size={16} />{t('shell.backToClubs')}
            </button>
            <button type="button" role="menuitem" style={S.item} onClick={signOut}>
              <Icon name="circle-x" size={16} />{t('auth.logout')}
            </button>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%' }}>
          <button type="button" style={{ ...S.footBtn, flex: 1, minWidth: 0 }} onClick={() => setMenu((v) => !v)}
            aria-haspopup="menu" aria-expanded={menu} aria-label={t('shell.userMenu')}>
            <Avatar name={meName} src={(currentMember && currentMember.avatarUrl) || (profile && (profile.avatar_url || profile.avatarUrl))} size={30} />
            <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
              <div style={S.footName}>{meName}</div>
              <div style={S.footRole}>{t('shell.footRole', { role: roleName(db.myRole || role), club: clubName })}</div>
            </div>
            <Icon name="chevron-down" size={15} style={{ color: 'rgba(255,255,255,.55)' }} />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            title={isDark ? t('common.themeLight') : t('common.themeDark')}
            aria-label={t('common.themeToggle')}
            style={{
              width: 32,
              height: 32,
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 6,
              background: 'rgba(255,255,255,.08)',
              border: '1px solid rgba(255,255,255,.12)',
              color: '#fff',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            <Icon name={isDark ? 'sun' : 'moon'} size={15} />
          </button>
        </div>
      </div>
    </nav>
  )
}

const S = {
  nav: {
    width: cfg.ui.sidebarWidth, flex: '0 0 auto', display: 'flex', flexDirection: 'column',
    background: 'var(--surface-nav)', borderRight: '1px solid var(--border-nav)',
  },
  head: {
    display: 'flex', alignItems: 'center', gap: 10, padding: '15px 16px',
    borderBottom: '1px solid var(--border-nav)',
  },
  logo: {
    width: 30, height: 30, flex: '0 0 auto', borderRadius: 8, background: 'var(--teal-500)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#04302C',
  },
  clubName: {
    font: '700 15px/1.15 var(--font-display)', color: '#fff', letterSpacing: '-0.015em',
    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
  },
  clubCode: { font: 'var(--type-mono)', color: 'rgba(255,255,255,.5)', letterSpacing: '.02em' },
  foot: { position: 'relative', padding: '10px 12px', borderTop: '1px solid var(--border-nav)' },
  footBtn: {
    display: 'flex', alignItems: 'center', gap: 9, width: '100%',
    padding: 0, border: 0, background: 'transparent', cursor: 'pointer',
  },
  scrim: { position: 'fixed', inset: 0, zIndex: 1 },
  menu: {
    position: 'absolute', zIndex: 2, left: 12, right: 12, bottom: '100%', marginBottom: 6,
    display: 'grid', padding: 4, borderRadius: 9, background: 'var(--surface-card)',
    border: '1px solid var(--border-subtle)', boxShadow: 'var(--shadow-sm)',
  },
  item: {
    display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 32,
    padding: '0 8px', border: 0, borderRadius: 6, background: 'transparent', cursor: 'pointer',
    font: 'var(--type-label)', color: 'var(--text-primary)', textAlign: 'left',
  },
  clubPopover: {
    position: 'absolute', zIndex: 10, left: 10, right: 10, top: 'calc(100% + 4px)',
    display: 'grid', padding: 6, borderRadius: 10, background: 'var(--surface-card)',
    border: '1px solid var(--border-subtle)',
    boxShadow: '0 10px 30px rgba(0, 0, 0, 0.25), 0 2px 8px rgba(0, 0, 0, 0.1)',
  },
  clubPopoverHeader: {
    padding: '4px 8px 6px',
    font: 'var(--type-overline)', textTransform: 'uppercase', letterSpacing: 'var(--tracking-caps)',
    color: 'var(--text-muted)', fontSize: 10,
  },
  clubItem: {
    display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 36,
    padding: '6px 8px', border: 0, borderRadius: 6, background: 'transparent', cursor: 'pointer',
    textAlign: 'left', font: 'var(--type-label)',
  },
  footName: {
    font: 'var(--type-label)', color: '#fff',
    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
  },
  footRole: {
    font: 'var(--type-caption)', color: 'rgba(255,255,255,.5)',
    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
  },
}
