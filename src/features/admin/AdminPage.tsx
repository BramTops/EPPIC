import { useState } from 'react'

import type { AdminStats } from '../../../shared/types'
import { useI18n } from '../../i18n'
import type { MessageKey } from '../../i18n/en'
import { errorMessage } from '../../i18n/errors'
import { api } from '../../lib/api'
import { formatDateTime } from '../../lib/time'
import { useResource } from '../../lib/use-resource'
import { HostShell, useAccount } from '../host/HostShell'

type View = 'stats' | 'hosts' | 'invitations' | 'events'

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

function Stats() {
  const { t } = useI18n()
  const [months, setMonths] = useState<1 | 3 | 6>(1)
  const stats = useResource(() => api.admin.stats(months), [months])
  const groups: [MessageKey, ReturnType<typeof statRows>][] = stats.data
    ? [
        ['admin.hosts', statRows(stats.data.hosts, STAT_LABELS.hosts)],
        ['admin.invitations', statRows(stats.data.invitations, STAT_LABELS.invitations)],
        ['admin.events', statRows(stats.data.events, STAT_LABELS.events)],
        ['admin.photos', statRows(stats.data.photos, STAT_LABELS.photos)],
      ]
    : []

  return (
    <section>
      <div className="tabs" role="group" aria-label={t('admin.range')}>
        {([1, 3, 6] as const).map((value) => (
          <button key={value} type="button" className={months === value ? 'tab is-active' : 'tab'} onClick={() => setMonths(value)}>
            {t('admin.months', { count: value })}
          </button>
        ))}
      </div>
      {stats.error ? <p className="form-error">{errorMessage(t, stats.error)}</p> : null}
      <div className="event-grid">
        {groups.map(([label, values]) => (
          <article className="panel event-card" key={label}>
            <h2>{t(label)}</h2>
            <dl className="stat-list">
              {values.map(({ key, label: metric, value }) => (
                <div key={key}>
                  <dt>{t(metric)}</dt>
                  <dd>{value ?? '—'}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
        {stats.data ? (
          <article className="panel event-card">
            <h2>{t('admin.storage')}</h2>
            <p>{(stats.data.storageBytes / 1024 ** 2).toFixed(1)} MB</p>
          </article>
        ) : null}
      </div>
    </section>
  )
}

function Lists({ view }: Readonly<{ view: Exclude<View, 'stats'> }>) {
  const { t, locale } = useI18n()
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const hosts = useResource(() => (view === 'hosts' ? api.admin.hosts(query) : Promise.resolve([])), [view, query])
  const invitations = useResource(() => (view === 'invitations' ? api.admin.invitations() : Promise.resolve([])), [view])
  const events = useResource(() => (view === 'events' ? api.admin.events() : Promise.resolve([])), [view])
  const date = (iso: string) => formatDateTime(iso, locale)

  async function act(confirmKey: Parameters<typeof t>[0] | null, action: string, params: Record<string, unknown>, reload: () => void) {
    if (confirmKey && !window.confirm(t(confirmKey))) return
    setError(null)
    try {
      await api.admin.act(action, params)
      reload()
    } catch (reason) {
      setError(errorMessage(t, reason))
    }
  }

  return (
    <section>
      {error ? <p className="form-error">{error}</p> : null}
      {view === 'hosts' ? (
        <>
          <input type="search" placeholder={t('admin.search')} value={query} onChange={(change) => setQuery(change.target.value)} />
          <table className="admin-table">
            <tbody>
              {hosts.data?.map((host) => (
                <tr key={host.userId}>
                  <td>{host.email}</td>
                  <td>{host.deletedAt ? t('admin.deleted') : host.suspendedAt ? t('admin.suspended') : t('admin.active')}</td>
                  <td>{date(host.lastSeenAt)}</td>
                  <td className="button-row">
                    {!host.deletedAt ? (
                      <>
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() =>
                            void act(host.suspendedAt ? null : 'admin.confirmSuspend', host.suspendedAt ? 'restore' : 'suspend', { userId: host.userId }, hosts.reload)
                          }
                        >
                          {t(host.suspendedAt ? 'admin.restore' : 'admin.suspend')}
                        </button>
                        <button
                          type="button"
                          className="danger-button"
                          onClick={() => void act('admin.confirmDelete', 'delete-account', { userId: host.userId }, hosts.reload)}
                        >
                          {t('admin.deleteAccount')}
                        </button>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}

      {view === 'invitations' ? (
        <table className="admin-table">
          <tbody>
            {invitations.data?.map((invitation) => (
              <tr key={invitation.email}>
                <td>{invitation.email}</td>
                <td>{invitation.invitedBy ?? '—'}</td>
                <td>{invitation.revokedAt ? t('account.revoked') : invitation.acceptedAt ? t('account.accepted') : date(invitation.createdAt)}</td>
                <td>
                  {!invitation.revokedAt && !invitation.acceptedAt ? (
                    <button
                      type="button"
                      className="danger-button"
                      onClick={() => void act('admin.confirmRevoke', 'revoke-invitation', { email: invitation.email }, invitations.reload)}
                    >
                      {t('admin.revoke')}
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {view === 'events' ? (
        <table className="admin-table">
          <tbody>
            {events.data?.map((event) => (
              <tr key={event.id}>
                <td>{event.internalName}</td>
                <td>{event.ownerEmail ?? '—'}</td>
                <td>{date(event.startsAt)}</td>
                <td>{t('admin.eventCounts', { photos: event.photoCount, guests: event.guestCount })}</td>
                <td>
                  <button
                    type="button"
                    className={event.enabled ? 'danger-button' : 'secondary-button'}
                    onClick={() =>
                      void act(event.enabled ? 'admin.confirmDisable' : null, 'event-enabled', { eventId: event.id, enabled: !event.enabled }, events.reload)
                    }
                  >
                    {t(event.enabled ? 'lifecycle.disable' : 'lifecycle.enable')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  )
}

function Admin() {
  const { t } = useI18n()
  const account = useAccount()
  const [view, setView] = useState<View>('stats')
  if (!account.isAdmin) return <p className="form-error">{t('error.forbidden')}</p>

  return (
    <main className="host-main">
      <p className="eyebrow">{t('admin.eyebrow')}</p>
      <h1 className="page-title">{t('admin.title')}</h1>
      <div className="tabs" role="tablist">
        {(['stats', 'hosts', 'invitations', 'events'] as const).map((key) => (
          <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? 'tab is-active' : 'tab'} onClick={() => setView(key)}>
            {t(`admin.view.${key}`)}
          </button>
        ))}
      </div>
      {view === 'stats' ? <Stats /> : <Lists view={view} />}
    </main>
  )
}

export default function AdminPage() {
  return (
    <HostShell>
      <Admin />
    </HostShell>
  )
}
