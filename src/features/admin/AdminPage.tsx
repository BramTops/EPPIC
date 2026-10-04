import { useEffect, useId, useMemo, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'

import { eventPhase } from '../../../shared/rules'
import type { AdminDay, AdminEvent, AdminHost, AdminInvitation, AdminRange, AdminStats } from '../../../shared/types'
import { useI18n } from '../../i18n'
import type { MessageKey } from '../../i18n/en'
import { errorMessage } from '../../i18n/errors'
import { api } from '../../lib/api'
import { formatDateTime } from '../../lib/time'
import { useResource } from '../../lib/use-resource'
import { Donut } from '../../ui/Donut'
import { Icon, type IconName } from '../../ui/Icon'
import { ThemeToggle } from '../../ui/theme'
import { HostAppBar, HostShell, initials, useAccount } from '../host/HostShell'
import './admin.css'

type View = 'stats' | 'hosts' | 'invitations' | 'events'

const VIEWS: readonly { key: View; icon: IconName }[] = [
  { key: 'stats', icon: 'chart' },
  { key: 'hosts', icon: 'users' },
  { key: 'invitations', icon: 'mail' },
  { key: 'events', icon: 'calendar' },
]

type StatGroup = 'hosts' | 'invitations' | 'events' | 'photos'
const STAT_LABELS = {
  hosts: {
    total: 'admin.stat.total',
    active: 'admin.stat.active',
    suspended: 'admin.stat.suspended',
  },
  invitations: {
    issued: 'admin.stat.issued',
    accepted: 'admin.stat.invitationAccepted',
    revoked: 'admin.stat.revoked',
  },
  events: {
    upcoming: 'admin.stat.upcoming',
    active: 'admin.stat.live',
    ended: 'admin.stat.ended',
  },
  photos: {
    uploaded: 'admin.stat.uploaded',
    processing: 'admin.stat.processing',
    pending: 'admin.stat.pending',
    accepted: 'admin.stat.photoAccepted',
    rejected: 'admin.stat.rejected',
    failed: 'admin.stat.failed',
    deleted: 'admin.stat.deleted',
    avgReadySeconds: 'admin.stat.avgReadySeconds',
  },
} as const satisfies { [Group in StatGroup]: Record<keyof AdminStats[Group], MessageKey> }

function statRows<T extends Record<string, number | null>>(values: T, labels: Record<keyof T, MessageKey>) {
  const entries = Object.entries(labels) as [keyof T, MessageKey][]
  return entries.map(([key, label]) => ({ key: String(key), label, value: values[key] ?? null }))
}

const stagger = (index: number) => ({ '--i': Math.min(index, 10) }) as CSSProperties

const DAY = 86_400_000
const HOUR = 3_600_000
const MINUTE = 60_000

/** "2 minutes ago" / "yesterday" for recent moments, a short date for older ones. */
function relativeTime(iso: string, locale: string, now = Date.now()): string {
  const target = Date.parse(iso)
  if (!Number.isFinite(target)) return ''
  const diff = target - now
  const age = Math.abs(diff)
  if (age >= 7 * DAY) {
    const sameYear = new Date(target).getFullYear() === new Date(now).getFullYear()
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' }).format(target)
  }
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (age >= DAY) return format.format(Math.round(diff / DAY), 'day')
  if (age >= HOUR) return format.format(Math.round(diff / HOUR), 'hour')
  if (age >= MINUTE) return format.format(Math.round(diff / MINUTE), 'minute')
  return format.format(0, 'second')
}

const AVATAR_GRADIENTS = ['var(--grad-coral)', 'var(--grad-cyan)', 'var(--grad-violet)'] as const
/** A stable accent per person so lists stay easy to scan. */
const avatarBackground = (email: string) => AVATAR_GRADIENTS[[...email].reduce((sum, char) => sum + char.charCodeAt(0), 0) % AVATAR_GRADIENTS.length]

const utcDay = (date: Date) => date.toISOString().slice(0, 10)

function activityDays(data: readonly AdminDay[] | undefined, months: AdminRange): AdminDay[] {
  const source = new Map((data ?? []).map((day) => [day.day, day]))
  const end = new Date()
  end.setUTCHours(0, 0, 0, 0)
  const start = new Date(end)
  start.setUTCMonth(start.getUTCMonth() - months)
  const days: AdminDay[] = []
  for (const cursor = start; cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const day = utcDay(cursor)
    days.push(source.get(day) ?? { day, uploaded: 0, accepted: 0, rejected: 0 })
  }
  return days
}

const CHART_WIDTH = 1000
const CHART_HEIGHT = 180
const CHART_TOP = 8

/** Smooth filled "mountain" for one series (Catmull-Rom curve through the daily values). */
function areaPath(values: readonly number[], max: number) {
  const points = values.map((value, index): [number, number] => [
    values.length < 2 ? CHART_WIDTH / 2 : (index / (values.length - 1)) * CHART_WIDTH,
    CHART_HEIGHT - (value / max) * (CHART_HEIGHT - CHART_TOP),
  ])
  const first = points[0]
  if (!first) return ''
  const fixed = (value: number) => value.toFixed(1)
  const clampY = (value: number) => Math.min(CHART_HEIGHT, Math.max(CHART_TOP, value))
  let path = `M0 ${CHART_HEIGHT} L${fixed(first[0])} ${fixed(first[1])}`
  for (let index = 0; index < points.length - 1; index++) {
    const [x0, y0] = points[Math.max(0, index - 1)]!
    const [x1, y1] = points[index]!
    const [x2, y2] = points[index + 1]!
    const [x3, y3] = points[Math.min(points.length - 1, index + 2)]!
    path += ` C${fixed(x1 + (x2 - x0) / 6)} ${fixed(clampY(y1 + (y2 - y0) / 6))} ${fixed(x2 - (x3 - x1) / 6)} ${fixed(clampY(y2 - (y3 - y1) / 6))} ${fixed(x2)} ${fixed(y2)}`
  }
  const last = points.at(-1)!
  return `${path} L${fixed(last[0])} ${CHART_HEIGHT} L${CHART_WIDTH} ${CHART_HEIGHT} Z`
}

function ActivityChart({ data, error, months, onRangeChange }: Readonly<{ data: readonly AdminDay[] | undefined; error: unknown; months: AdminRange; onRangeChange: (months: AdminRange) => void }>) {
  const { t, locale } = useI18n()
  const days = useMemo(() => activityDays(data, months), [data, months])
  const [selected, setSelected] = useState<number | null>(null)
  const gradients = useId()
  const summaryId = useId()
  const last = days.length - 1
  const maximum = Math.max(1, ...days.flatMap((day) => [day.uploaded, day.accepted, day.rejected]))
  const selectedDay = selected === null ? null : days[selected]
  const formatter = new Intl.NumberFormat(locale)
  const dateLabel = (day: string) => new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
  const axisLabel = (day: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
  const totals = days.reduce((sum, day) => ({ uploaded: sum.uploaded + day.uploaded, accepted: sum.accepted + day.accepted, rejected: sum.rejected + day.rejected }), { uploaded: 0, accepted: 0, rejected: 0 })
  const dayText = (day: AdminDay) =>
    `${dateLabel(day.day)}: ${formatter.format(day.uploaded)} ${t('admin.stat.uploaded').toLowerCase()}, ${formatter.format(day.accepted)} ${t('admin.stat.photoAccepted').toLowerCase()}, ${formatter.format(day.rejected)} ${t('admin.stat.rejected').toLowerCase()}`
  const axis = [0, 0.25, 0.5, 0.75, 1].map((share) => days[Math.round(share * last)])

  function pick(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width > 0) setSelected(Math.round(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * last))
  }

  function step(event: KeyboardEvent<HTMLDivElement>) {
    const current = selected ?? last
    const next = { ArrowLeft: current - 1, ArrowDown: current - 1, ArrowRight: current + 1, ArrowUp: current + 1, Home: 0, End: last }[event.key]
    if (event.key === 'Escape') setSelected(null)
    if (next === undefined) return
    event.preventDefault()
    setSelected(Math.min(last, Math.max(0, next)))
  }

  return (
    <section className="card admin-chart-card rise" style={stagger(2)} aria-labelledby={`${gradients}-title`}>
      <div className="admin-chart-head">
        <h2 id={`${gradients}-title`}>{t('admin.chartTitle')}</h2>
        <div className="admin-range" role="group" aria-label={t('admin.range')}>
          {([1, 3, 6, 12] as const).map((value) => (
            <button key={value} type="button" className={months === value ? 'is-active' : undefined} aria-pressed={months === value} onClick={() => onRangeChange(value)}>
              {t('admin.months', { count: value })}
            </button>
          ))}
        </div>
      </div>
      <div className="admin-chart-legend" aria-hidden="true">
        <span className="admin-legend-uploaded">{t('admin.stat.uploaded')}</span>
        <span className="admin-legend-accepted">{t('admin.stat.photoAccepted')}</span>
        <span className="admin-legend-rejected">{t('admin.stat.rejected')}</span>
      </div>
      {data ? (
        <>
          <p className="visually-hidden" id={summaryId}>
            {t('admin.chartSummary', { period: t('admin.months', { count: months }), uploaded: formatter.format(totals.uploaded), accepted: formatter.format(totals.accepted), rejected: formatter.format(totals.rejected) })}
          </p>
          <div
            className="admin-chart-plot"
            role="slider"
            tabIndex={0}
            aria-label={t('admin.chartTitle')}
            aria-describedby={summaryId}
            aria-orientation="horizontal"
            aria-valuemin={0}
            aria-valuemax={last}
            aria-valuenow={selected ?? last}
            aria-valuetext={dayText(days[selected ?? last]!)}
            onPointerDown={pick}
            onPointerMove={pick}
            onMouseLeave={() => setSelected(null)}
            onFocus={() => setSelected((current) => current ?? last)}
            onBlur={() => setSelected(null)}
            onKeyDown={step}
          >
            <svg viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id={`${gradients}-uploaded`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b3b1fa" stopOpacity=".95" /><stop offset="1" stopColor="#706dd8" stopOpacity=".55" /></linearGradient>
                <linearGradient id={`${gradients}-accepted`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#74e3f2" stopOpacity=".95" /><stop offset="1" stopColor="#0aa3cc" stopOpacity=".8" /></linearGradient>
                <linearGradient id={`${gradients}-rejected`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ff7a5c" /><stop offset="1" stopColor="#c41f16" stopOpacity=".85" /></linearGradient>
              </defs>
              <path d={areaPath(days.map((day) => day.uploaded), maximum)} fill={`url(#${gradients}-uploaded)`} />
              <path d={areaPath(days.map((day) => day.accepted), maximum)} fill={`url(#${gradients}-accepted)`} />
              <path d={areaPath(days.map((day) => day.rejected), maximum)} fill={`url(#${gradients}-rejected)`} />
            </svg>
            {selectedDay ? (
              <>
                <div className="admin-chart-tooltip" style={{ left: `${Math.max(14, Math.min(86, ((selected ?? 0) / Math.max(1, last)) * 100))}%` }} aria-hidden="true">
                  <b>{dateLabel(selectedDay.day)}</b>
                  <span>{t('admin.stat.uploaded')} <strong>{formatter.format(selectedDay.uploaded)}</strong></span>
                  <span>{t('admin.stat.photoAccepted')} <strong>{formatter.format(selectedDay.accepted)}</strong></span>
                  <span>{t('admin.stat.rejected')} <strong>{formatter.format(selectedDay.rejected)}</strong></span>
                </div>
                <span
                  className="admin-chart-marker"
                  style={{ left: `${((selected ?? 0) / Math.max(1, last)) * 100}%`, top: `${(1 - (selectedDay.uploaded / maximum) * ((CHART_HEIGHT - CHART_TOP) / CHART_HEIGHT)) * 100}%` }}
                  aria-hidden="true"
                />
              </>
            ) : null}
          </div>
        </>
      ) : (
        <div className="admin-chart-loading" role={error ? 'alert' : 'status'}>
          {error ? errorMessage(t, error) : t('common.loading')}
        </div>
      )}
      <div className="admin-chart-axis" aria-hidden="true">
        {axis.map((day, index) => <span key={index}>{day ? axisLabel(day.day) : ''}</span>)}
      </div>
    </section>
  )
}

function MetricTiles({ stats }: Readonly<{ stats: AdminStats }>) {
  const { t, locale } = useI18n()
  const number = new Intl.NumberFormat(locale)
  const approved = stats.photos.uploaded ? Math.min(100, Math.round((stats.photos.accepted / stats.photos.uploaded) * 100)) : 0
  const storageMb = stats.storageBytes / 1024 ** 2
  const storageUnit = storageMb >= 1024 ? 'GB' : 'MB'
  const storageValue = number.format(Number((storageMb >= 1024 ? storageMb / 1024 : storageMb).toFixed(storageMb >= 100 && storageMb < 1024 ? 0 : 1)))
  const storageLabel = `${storageValue} ${storageUnit}`
  const quotaLabel = `${number.format(Math.round(stats.storageQuotaBytes / 1024 ** 2))} MB`
  const splitLabel = (count: number, key: MessageKey) => `${number.format(count)} ${t(key).toLowerCase()}`

  return (
    <div className="admin-metric-tiles">
      <section className="tile tile--coral admin-metric-tile rise" style={stagger(3)} aria-label={t('admin.hosts')}>
        <Donut value={stats.hosts.total ? (stats.hosts.active / stats.hosts.total) * 100 : 0} size={170} label={t('admin.hostDonutLabel', { active: stats.hosts.active, total: stats.hosts.total })}>
          <span className="num">{number.format(stats.hosts.active)}</span>
          <small>{t('admin.ofTotal', { total: number.format(stats.hosts.total) })}</small>
        </Donut>
        <h3>{t('admin.hosts')}</h3>
        <p>{t('admin.activeAccounts')}</p>
        <div className="admin-metric-split">
          <span>{splitLabel(stats.hosts.suspended, 'admin.suspended')}</span>
          <span>{splitLabel(Math.max(0, stats.hosts.total - stats.hosts.active - stats.hosts.suspended), 'admin.deleted')}</span>
        </div>
      </section>
      <section className="tile tile--violet admin-metric-tile rise" style={stagger(4)} aria-label={t('admin.photos')}>
        <Donut value={approved} size={170} label={t('admin.photoDonutLabel', { percent: approved })}>
          <span className="num">{approved}%</span>
          <small>{t('admin.stat.photoAccepted').toLowerCase()}</small>
        </Donut>
        <h3>{t('admin.photos')}</h3>
        <p>{number.format(stats.photos.uploaded)} {t('admin.stat.uploaded').toLowerCase()}</p>
        <div className="admin-metric-split">
          <span>{splitLabel(stats.photos.pending, 'admin.stat.pending')}</span>
          <span>{stats.photos.avgReadySeconds == null ? '—' : `~${number.format(stats.photos.avgReadySeconds)} s`}</span>
        </div>
      </section>
      <section className="tile tile--cyan admin-metric-tile rise" style={stagger(5)} aria-label={t('admin.storage')}>
        <Donut value={Math.min(100, (stats.storageBytes / stats.storageQuotaBytes) * 100)} size={170} label={t('admin.storageDonutLabel', { amount: storageLabel, quota: quotaLabel })}>
          <span className="num">{storageValue}</span>
          <small>{storageUnit}</small>
        </Donut>
        <h3>{t('admin.storage')}</h3>
        <p>{t('admin.storageUsed')}</p>
        <div className="admin-metric-split">
          <span>{splitLabel(stats.events.active, 'admin.stat.live')}</span>
          <span>{splitLabel(stats.events.ended, 'admin.stat.ended')}</span>
        </div>
      </section>
    </div>
  )
}

function Person({ email, meta, tone, avatar }: Readonly<{ email: string; meta: string; tone: 'active' | 'pending' | 'suspended'; avatar: ReactNode }>) {
  const { t } = useI18n()
  return (
    <li className="admin-person">
      {avatar}
      <span>
        <b title={email}>{email}</b>
        <small>{meta}</small>
      </span>
      <span className={`status-ring admin-status--${tone}`} role="img" aria-label={t(tone === 'active' ? 'admin.active' : tone === 'pending' ? 'admin.pendingInvite' : 'admin.suspended')} />
    </li>
  )
}

function HostOverview() {
  const { t, locale } = useI18n()
  const hosts = useResource(() => api.admin.hosts(''), [])
  const invitations = useResource(() => api.admin.invitations(), [])
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const byRecent = (a: AdminHost, b: AdminHost) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt)
  const activeHosts = (hosts.data ?? []).filter((host) => !host.suspendedAt && !host.deletedAt && host.email.toLowerCase().includes(needle)).sort(byRecent).slice(0, 3)
  const suspended = (hosts.data ?? []).filter((host) => host.suspendedAt && !host.deletedAt).slice(0, 2)
  const pending = (invitations.data ?? []).filter((invite) => !invite.acceptedAt && !invite.revokedAt).slice(0, 2)
  const error = hosts.error ?? invitations.error

  return (
    <aside className="card admin-people rise" style={stagger(4)} aria-label={t('admin.peopleLabel')}>
      <label className="admin-search">
        <Icon name="search" size="sm" />
        <input type="search" aria-label={t('admin.search')} placeholder={t('admin.search')} value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {error ? <p className="form-error" role="alert">{errorMessage(t, error)}</p> : null}
      {!hosts.data && !error ? <p className="loading-copy" role="status">{t('common.loading')}</p> : null}
      <h2>{t('admin.activeAccounts')}</h2>
      <ul>
        {activeHosts.map((host) => (
          <Person
            key={host.userId}
            email={host.email}
            meta={t(host.eventCount === 1 ? 'admin.hostSeenOne' : 'admin.hostSeen', { time: relativeTime(host.lastSeenAt, locale), count: host.eventCount })}
            tone="active"
            avatar={<span className="avatar" style={{ background: avatarBackground(host.email) }} aria-hidden="true">{initials(host.email)}</span>}
          />
        ))}
      </ul>
      {hosts.data && activeHosts.length === 0 ? <p className="admin-list-empty">{t('admin.noActiveHosts')}</p> : null}
      <h2>{t('admin.needsAttention')}</h2>
      <ul>
        {pending.map((invite) => (
          <Person
            key={`invite-${invite.email}`}
            email={invite.email}
            meta={t('admin.invitationSent', { time: relativeTime(invite.createdAt, locale) })}
            tone="pending"
            avatar={<span className="avatar admin-avatar--invite" aria-hidden="true">{initials(invite.email)}</span>}
          />
        ))}
        {suspended.map((host) => (
          <Person
            key={host.userId}
            email={host.email}
            meta={t('admin.suspendedOn', { time: relativeTime(host.suspendedAt!, locale) })}
            tone="suspended"
            avatar={<span className="avatar admin-avatar--suspended" aria-hidden="true">{initials(host.email)}</span>}
          />
        ))}
      </ul>
      {hosts.data && invitations.data && pending.length === 0 && suspended.length === 0 ? <p className="admin-list-empty">{t('admin.noAttention')}</p> : null}
    </aside>
  )
}

function Stats() {
  const { t, locale } = useI18n()
  const [months, setMonths] = useState<AdminRange>(3)
  const stats = useResource(() => api.admin.stats(months), [months])
  const daily = useResource(() => api.admin.daily(months), [months])
  const groups: [MessageKey, ReturnType<typeof statRows>][] = stats.data
    ? [
        ['admin.hosts', statRows(stats.data.hosts, STAT_LABELS.hosts)],
        ['admin.invitations', statRows(stats.data.invitations, STAT_LABELS.invitations)],
        ['admin.events', statRows(stats.data.events, STAT_LABELS.events)],
        ['admin.photos', statRows(stats.data.photos, STAT_LABELS.photos)],
      ]
    : []

  return (
    <div className="admin-overview-layout">
      <div className="admin-overview-main">
        {stats.error ? <p className="form-error" role="alert">{errorMessage(t, stats.error)}</p> : null}
        <ActivityChart data={daily.data} error={daily.error} months={months} onRangeChange={setMonths} />
        {stats.data ? <MetricTiles stats={stats.data} /> : stats.error ? null : <p className="loading-copy" role="status">{t('common.loading')}</p>}
      </div>
      <HostOverview />
      {stats.data ? (
        <div className="admin-stat-groups">
          {groups.map(([label, values], index) => (
            <article className="card admin-stat-card rise" style={stagger(6 + index)} key={label}>
              <h2>{t(label)}</h2>
              <dl>
                {values.map(({ key, label: metric, value }) => (
                  <div key={key}>
                    <dt>{t(metric)}</dt>
                    <dd className="num">{value == null ? '—' : new Intl.NumberFormat(locale).format(value)}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** One card per record: leading visual, title with meta lines, status chips and actions. */
function AdminRow({ lead, title, lines, chips, actions, index }: Readonly<{ lead: ReactNode; title: string; lines: readonly (ReactNode | null)[]; chips: ReactNode; actions: ReactNode; index: number }>) {
  return (
    <li className="card admin-row rise" style={stagger(index)}>
      {lead}
      <span className="admin-row-text">
        <b title={title}>{title}</b>
        {lines.filter(Boolean).map((line, position) => <small key={position}>{line}</small>)}
      </span>
      <span className="admin-row-chips badge-row">{chips}</span>
      <span className="admin-row-actions">{actions}</span>
    </li>
  )
}

function Search({ label, value, onChange }: Readonly<{ label: string; value: string; onChange: (value: string) => void }>) {
  return (
    <label className="admin-search admin-list-search">
      <Icon name="search" size="sm" />
      <input type="search" aria-label={label} placeholder={label} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}

function HostRows({ hosts, onAct, locale }: Readonly<{ hosts: readonly AdminHost[]; onAct: Actor; locale: string }>) {
  const { t } = useI18n()
  return (
    <>
      {hosts.map((host, index) => {
        const status = host.deletedAt ? 'deleted' : host.suspendedAt ? 'suspended' : 'active'
        const count = host.eventCount
        return (
          <AdminRow
            key={host.userId}
            index={index}
            lead={<span className={`avatar admin-row-lead${status === 'active' ? '' : ' admin-avatar--suspended'}`} style={status === 'active' ? { background: avatarBackground(host.email) } : undefined} aria-hidden="true">{initials(host.email)}</span>}
            title={host.email}
            lines={[t(count === 1 ? 'admin.hostSeenOne' : 'admin.hostSeen', { time: relativeTime(host.lastSeenAt, locale), count })]}
            chips={
              <span className={`chip ${status === 'active' ? 'chip--green' : status === 'suspended' ? 'chip--coral' : ''}`}>
                {status === 'active' ? <span className="dot" aria-hidden="true" /> : null}
                {t(`admin.${status}`)}
              </span>
            }
            actions={
              !host.deletedAt ? (
                <>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => onAct(host.suspendedAt ? null : 'admin.confirmSuspend', host.suspendedAt ? 'restore' : 'suspend', { userId: host.userId })}
                  >
                    <Icon name={host.suspendedAt ? 'undo' : 'pause'} size="sm" />
                    {t(host.suspendedAt ? 'admin.restore' : 'admin.suspend')}
                    <span className="visually-hidden"> {host.email}</span>
                  </button>
                  <button type="button" className="btn btn--danger btn--sm" onClick={() => onAct('admin.confirmDelete', 'delete-account', { userId: host.userId })}>
                    <Icon name="trash" size="sm" />
                    {t('admin.deleteAccount')}
                    <span className="visually-hidden"> {host.email}</span>
                  </button>
                </>
              ) : null
            }
          />
        )
      })}
    </>
  )
}

function InvitationRows({ invitations, onAct, locale }: Readonly<{ invitations: readonly AdminInvitation[]; onAct: Actor; locale: string }>) {
  const { t } = useI18n()
  return (
    <>
      {invitations.map((invitation, index) => {
        const open = !invitation.revokedAt && !invitation.acceptedAt
        return (
          <AdminRow
            key={invitation.email}
            index={index}
            lead={<span className={`avatar admin-row-lead${open ? ' admin-avatar--invite' : ' admin-avatar--suspended'}`} aria-hidden="true"><Icon name="mail" size="sm" /></span>}
            title={invitation.email}
            lines={[
              invitation.invitedBy ? t('admin.invitedBy', { email: invitation.invitedBy }) : null,
              t('admin.invitationSent', { time: relativeTime(invitation.createdAt, locale) }),
            ]}
            chips={
              invitation.revokedAt ? (
                <span className="chip chip--coral">{t('account.revoked')}</span>
              ) : invitation.acceptedAt ? (
                <span className="chip chip--green">{t('account.accepted')}</span>
              ) : (
                <span className="chip chip--amber">{t('admin.invitePending')}</span>
              )
            }
            actions={
              open ? (
                <button type="button" className="btn btn--danger btn--sm" onClick={() => onAct('admin.confirmRevoke', 'revoke-invitation', { email: invitation.email })}>
                  <Icon name="x" size="sm" />
                  {t('admin.revoke')}
                  <span className="visually-hidden"> {invitation.email}</span>
                </button>
              ) : null
            }
          />
        )
      })}
    </>
  )
}

const PHASE_CHIP = { live: 'chip--coral', upcoming: 'chip--violet', ended: 'chip--cyan' } as const

function EventRows({ events, onAct, locale }: Readonly<{ events: readonly AdminEvent[]; onAct: Actor; locale: string }>) {
  const { t } = useI18n()
  const now = Date.now()
  return (
    <>
      {events.map((event, index) => {
        const phase = eventPhase(event, now)
        const start = new Date(event.startsAt)
        const day = new Intl.DateTimeFormat(locale, { day: '2-digit' }).format(start)
        const month = new Intl.DateTimeFormat(locale, { month: 'short' }).format(start).replace(/\.$/, '')
        return (
          <AdminRow
            key={event.id}
            index={index}
            lead={
              <span className={`admin-date admin-row-lead admin-date--${phase}`} aria-hidden="true">
                <b>{day}</b>
                {month}
              </span>
            }
            title={event.internalName}
            lines={[
              <>
                <Icon name="user" size="sm" />
                <span className="visually-hidden">{t('admin.col.owner')}: </span>
                {event.ownerEmail ?? '—'}
              </>,
              <>
                <Icon name="calendar" size="sm" />
                {formatDateTime(event.startsAt, locale)} – {formatDateTime(event.endsAt, locale)}
              </>,
              <>
                <Icon name="images" size="sm" />
                {t('admin.eventCounts', { photos: event.photoCount, guests: event.guestCount })}
              </>,
            ]}
            chips={
              <>
                <span className={`chip ${PHASE_CHIP[phase]}`}>
                  {phase === 'live' ? <span className="dot dot--pulse" aria-hidden="true" /> : null}
                  {t(`phase.${phase}`)}
                </span>
                {!event.enabled ? <span className="chip chip--coral">{t('phase.disabled')}</span> : null}
              </>
            }
            actions={
              <button
                type="button"
                className={`btn btn--sm ${event.enabled ? 'btn--danger' : 'btn--ghost'}`}
                onClick={() => onAct(event.enabled ? 'admin.confirmDisable' : null, 'event-enabled', { eventId: event.id, enabled: !event.enabled })}
              >
                <Icon name={event.enabled ? 'pause' : 'play'} size="sm" />
                {t(event.enabled ? 'lifecycle.disable' : 'lifecycle.enable')}
                <span className="visually-hidden"> {event.internalName}</span>
              </button>
            }
          />
        )
      })}
    </>
  )
}

type Actor = (confirmKey: MessageKey | null, action: string, params: Record<string, unknown>) => void

function Lists({ view }: Readonly<{ view: Exclude<View, 'stats'> }>) {
  const { t, locale } = useI18n()
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const serverQuery = useDebounced(query)
  const hosts = useResource(() => (view === 'hosts' ? api.admin.hosts(serverQuery) : Promise.resolve([])), [view, serverQuery])
  const invitations = useResource(() => (view === 'invitations' ? api.admin.invitations() : Promise.resolve([])), [view])
  const events = useResource(() => (view === 'events' ? api.admin.events() : Promise.resolve([])), [view])
  const needle = query.trim().toLowerCase()
  const shownInvitations = invitations.data?.filter((invitation) => invitation.email.toLowerCase().includes(needle))
  const shownEvents = events.data?.filter((event) => event.internalName.toLowerCase().includes(needle) || (event.ownerEmail ?? '').toLowerCase().includes(needle))
  const current = view === 'hosts' ? hosts : view === 'invitations' ? invitations : events
  const shown = view === 'hosts' ? hosts.data : view === 'invitations' ? shownInvitations : shownEvents
  const reload = current.reload

  async function act(confirmKey: MessageKey | null, action: string, params: Record<string, unknown>) {
    if (confirmKey && !window.confirm(t(confirmKey))) return
    setError(null)
    try {
      await api.admin.act(action, params)
      reload()
    } catch (reason) {
      setError(errorMessage(t, reason))
    }
  }

  const run: Actor = (confirmKey, action, params) => void act(confirmKey, action, params)
  const placeholder = view === 'hosts' ? 'admin.search' : view === 'invitations' ? 'admin.searchInvitations' : 'admin.searchEvents'
  const empty = view === 'hosts' ? 'admin.noHosts' : view === 'invitations' ? 'admin.noInvitations' : 'admin.noEvents'

  return (
    <div className="admin-list-view">
      <Search label={t(placeholder)} value={query} onChange={setQuery} />
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {current.error ? <p className="form-error" role="alert">{errorMessage(t, current.error)}</p> : null}
      {!current.data && !current.error ? <p className="loading-copy" role="status">{t('common.loading')}</p> : null}
      {shown?.length === 0 ? <p className="card admin-list-empty">{t(empty)}</p> : null}
      {shown && shown.length > 0 ? (
        <ul className="admin-rows">
          {view === 'hosts' ? <HostRows hosts={hosts.data ?? []} onAct={run} locale={locale} /> : null}
          {view === 'invitations' ? <InvitationRows invitations={shownInvitations ?? []} onAct={run} locale={locale} /> : null}
          {view === 'events' ? <EventRows events={shownEvents ?? []} onAct={run} locale={locale} /> : null}
        </ul>
      ) : null}
    </div>
  )
}

function Admin() {
  const { t } = useI18n()
  const account = useAccount()
  const [view, setView] = useState<View>('stats')
  if (!account.isAdmin) return <p className="form-error">{t('error.forbidden')}</p>

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = VIEWS.findIndex((item) => item.key === view)
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: VIEWS.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    const target = VIEWS[(next + VIEWS.length) % VIEWS.length]!
    setView(target.key)
    document.getElementById(`admin-tab-${target.key}`)?.focus()
  }

  return (
    <>
      <HostAppBar>
        <span className="host-hello">
          <span className="avatar" aria-hidden="true">{initials(account.email)}</span>
          <span>
            <small>{t('admin.eyebrow')}</small>
            <b>{t('admin.title')}</b>
          </span>
        </span>
        <ThemeToggle />
      </HostAppBar>
      <main className="host-main admin-page">
        <div className="host-heading rise">
          <h1 className="page-title">{t(`admin.view.${view}`)}</h1>
        </div>
        <div className="pill-row admin-views rise" style={stagger(1)} role="tablist" aria-label={t('admin.title')} onKeyDown={onKeyDown}>
          {VIEWS.map(({ key, icon }) => (
            <button
              key={key}
              id={`admin-tab-${key}`}
              type="button"
              role="tab"
              className={view === key ? 'pill is-active' : 'pill'}
              aria-selected={view === key}
              aria-controls="admin-panel"
              tabIndex={view === key ? 0 : -1}
              onClick={() => setView(key)}
            >
              <Icon name={icon} size="sm" />
              {t(`admin.view.${key}`)}
            </button>
          ))}
        </div>
        <div id="admin-panel" role="tabpanel" aria-labelledby={`admin-tab-${view}`} className="admin-panel">
          {view === 'stats' ? <Stats /> : <Lists key={view} view={view} />}
        </div>
      </main>
    </>
  )
}

export default function AdminPage() {
  return (
    <HostShell>
      <Admin />
    </HostShell>
  )
}
