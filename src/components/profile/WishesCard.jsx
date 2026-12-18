// Hồ sơ cá nhân: "Lời chúc đã nhận" — đọc `event_wishes` (0116), RLS chỉ trả lời chúc gửi cho
// chính mình. Chia theo năm để so từng năm, trong năm gom theo dịp (sinh nhật, 20/10…).

import { useEffect, useMemo, useState } from 'react'
import { Card } from '#ds'
import { Empty } from '#ui'
import { useApp } from '#contexts/AppContext.jsx'
import { t } from '#i18n'

const EVENT_ICON = { birthday: '🎂', 2010: '🌸' }

export default function WishesCard({ me }) {
  const { db, a } = useApp()
  const [rows, setRows] = useState(null)
  const [pick, setPick] = useState(null)

  useEffect(() => {
    let live = true
    a.loadWishes(me.id).then((r) => { if (live) setRows(r) })
    return () => { live = false }
  }, [a, me.id])

  // Năm mới nhất trước (loadWishes đã sắp), kèm số lời chúc để so nhanh giữa các năm.
  const years = useMemo(() => {
    const n = {}
    ;(rows || []).forEach((r) => { n[r.year] = (n[r.year] || 0) + 1 })
    return Object.keys(n).map(Number).sort((x, y) => y - x).map((y) => ({ y, n: n[y] }))
  }, [rows])
  const year = pick ?? years[0]?.y
  const groups = useMemo(() => {
    const g = {}
    ;(rows || []).filter((r) => r.year === year).forEach((r) => { (g[r.event] = g[r.event] || []).push(r) })
    return Object.entries(g)
  }, [rows, year])
  const nameOf = (id) => (db.members || []).find((x) => x.id === id)?.name || t('wishes.someone')
  const label = (ev) => (t(`wishes.event.${ev}`) === `wishes.event.${ev}` ? ev : t(`wishes.event.${ev}`))

  return (
    <Card title={t('wishes.profileTitle')} subtitle={t('wishes.profileSub')} icon="gift" padding="16px 18px">
      {rows === null ? (
        <span style={{ font: 'var(--type-caption)', color: 'var(--text-muted)' }}>{t('wishes.loading')}</span>
      ) : !rows.length ? (
        <Empty icon="gift" title={t('wishes.profileEmpty')} hint={t('wishes.profileEmptyHint')} />
      ) : (
        <div style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {years.map(({ y, n }) => (
              <button key={y} type="button" onClick={() => setPick(y)} style={S.pill(y === year)}>
                {y} <span style={{ font: '600 11px/1 var(--font-mono)', color: 'var(--text-muted)' }}>· {n}</span>
              </button>
            ))}
          </div>
          {groups.map(([ev, list]) => (
            <div key={ev} style={{ display: 'grid', gap: 8 }}>
              <span style={{ font: '600 13px/1.2 var(--font-sans)', color: 'var(--text-secondary)' }}>
                {EVENT_ICON[ev] ? EVENT_ICON[ev] + ' ' : ''}{label(ev)} · {t('wishes.count', { n: list.length })}
              </span>
              {list.map((r) => (
                <div key={r.id} style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--surface-inset)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ font: '600 12px/1.2 var(--font-sans)', color: 'var(--text-primary)', marginBottom: 4 }}>{nameOf(r.from_member)}</div>
                  <div style={{ font: '400 14px/1.5 var(--font-sans)', color: 'var(--text-secondary)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.text}</div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

const S = {
  pill: (on) => ({
    padding: '7px 12px', borderRadius: 99, border: '1px solid', cursor: 'pointer',
    borderColor: on ? 'var(--teal-500)' : 'var(--border-subtle)',
    background: on ? 'var(--surface-accent-soft)' : 'var(--surface-card)',
    color: 'var(--text-primary)', font: '600 12px/1 var(--font-sans)',
  }),
}
