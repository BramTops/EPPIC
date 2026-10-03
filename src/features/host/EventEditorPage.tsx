import { useState, type FormEvent } from 'react'

import { eventPhase, LIMITS } from '../../../shared/rules'
import type { EventDetail, EventSettings } from '../../../shared/types'
import { Link, navigate } from '../../app/router'
import { useI18n } from '../../i18n'
import { errorMessage } from '../../i18n/errors'
import { api, ApiError } from '../../lib/api'
import { formatDateTime } from '../../lib/time'
import { useResource } from '../../lib/use-resource'
import { QrCode } from '../../ui/QrCode'
import { EventBadges } from './badges'
import { defaultSettings, EventForm } from './EventForm'
import { HostShell } from './HostShell'

type Notice = Readonly<{ kind: 'error' | 'notice'; text: string }>

function Message({ notice }: Readonly<{ notice: Notice | null }>) {
  if (!notice) return null
  return (
    <p className={notice.kind === 'error' ? 'form-error' : 'notice'} role={notice.kind === 'error' ? 'alert' : 'status'}>
      {notice.text}
    </p>
  )
}

function CreateEvent() {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)

  async function create(settings: EventSettings) {
    setBusy(true)
    setNotice(null)
    try {
      const { id } = await api.events.create(settings)
      navigate(`/host/events/${id}`, true)
    } catch (error) {
      setNotice({ kind: 'error', text: scheduleAwareError(t, error) })
      setBusy(false)
    }
  }

  return (
    <main className="host-main">
      <Link className="back-link" href="/host/events">
        {t('common.backEvents')}
      </Link>
      <p className="eyebrow">{t('editor.newEyebrow')}</p>
      <h1 className="page-title">{t('editor.newTitle')}</h1>
      <Message notice={notice} />
      <EventForm initial={defaultSettings()} scheduleLocked={false} busy={busy} submitLabel={t('editor.create')} onSubmit={create} />
    </main>
  )
}

function scheduleAwareError(t: ReturnType<typeof useI18n>['t'], error: unknown): string {
  if (error instanceof ApiError && error.code === 'schedule_invalid' && error.detail?.issue) {
    return t(`schedule.${error.detail.issue}`, {
      hours: LIMITS.maxDurationMinutes / 60,
      weeks: LIMITS.createHorizonDays / 7,
    })
  }
  return errorMessage(t, error)
}

function Sidebar({ event, onChange }: Readonly<{ event: EventDetail; onChange: (event: EventDetail) => void }>) {
  const { t, locale } = useI18n()
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [cohost, setCohost] = useState('')
  const phase = eventPhase(event)

  async function run(key: string, task: () => Promise<EventDetail | void>, success?: string) {
    setBusy(key)
    setNotice(null)
    try {
      const updated = await task()
      if (updated) onChange(updated)
      if (success) setNotice({ kind: 'notice', text: success })
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(t, error) })
    } finally {
      setBusy(null)
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setNotice({ kind: 'notice', text: t('links.copied') })
    } catch {
      setNotice({ kind: 'error', text: t('links.copyFailed') })
    }
  }

  async function download() {
    await run('download', async () => {
      const { url } = await api.photos.exportUrl(event.id)
      // Plain navigation streams the ZIP to disk instead of into page memory.
      window.location.assign(url)
    })
  }

  function addCohost(submit: FormEvent<HTMLFormElement>) {
    submit.preventDefault()
    void run('cohost', () => api.events.cohost(event.id, cohost, true), t('cohosts.added')).then(() => setCohost(''))
  }

  const links = [
    { key: 'join' as const, label: t('links.join'), url: event.joinUrl },
    { key: 'show' as const, label: t('links.show'), url: event.showUrl },
  ]

  return (
    <aside className="editor-sidebar">
      <Message notice={notice} />

      <section className="panel lifecycle-panel">
        <p className="status-label">{t('lifecycle.title')}</p>
        <p>
          {t(`lifecycle.${phase}`, {
            start: formatDateTime(event.startsAt, locale, event.timezone),
            end: formatDateTime(event.endsAt, locale, event.timezone),
          })}
        </p>
        {!event.enabled ? <p>{t('lifecycle.disabledHelp')}</p> : null}
        <div className="button-row">
          <button
            type="button"
            className="secondary-button"
            disabled={busy !== null}
            onClick={() =>
              void run('enabled', () => api.events.update(event.id, { enabled: !event.enabled }), t(event.enabled ? 'lifecycle.disabled' : 'lifecycle.enabled'))
            }
          >
            {t(event.enabled ? 'lifecycle.disable' : 'lifecycle.enable')}
          </button>
          {phase === 'live' ? (
            <button
              type="button"
              className="danger-button"
              disabled={busy !== null}
              onClick={() => window.confirm(t('lifecycle.endConfirm')) && void run('end', () => api.events.end(event.id))}
            >
              {t('lifecycle.end')}
            </button>
          ) : null}
        </div>
      </section>

      <section className="panel share-panel">
        <p className="status-label">{t('links.title')}</p>
        {links.map((link) => (
          <div key={link.key} className="share-link">
            <label htmlFor={`${link.key}-link`}>{link.label}</label>
            <div className="copy-row">
              <input id={`${link.key}-link`} readOnly value={link.url} onFocus={(focus) => focus.target.select()} />
              <button type="button" onClick={() => void copy(link.url)}>
                {t('links.copy')}
              </button>
            </div>
            <div className="share-actions">
              {link.key === 'join' ? (
                <details>
                  <summary>{t('links.qr')}</summary>
                  <QrCode value={link.url} label={t('links.qrLabel')} />
                </details>
              ) : (
                <a href={link.url} target="_blank" rel="noreferrer">
                  {t('links.open')}
                </a>
              )}
              <button
                type="button"
                className="text-button"
                disabled={busy !== null}
                onClick={() =>
                  window.confirm(t('links.rotateConfirm')) &&
                  void run(`rotate-${link.key}`, () => api.events.rotate(event.id, link.key), t('links.rotated'))
                }
              >
                {t('links.rotate')}
              </button>
            </div>
          </div>
        ))}
        <p className="field-help">{t('links.help')}</p>
      </section>

      <section className="panel cleanup-panel">
        <p className="status-label">{t('collection.title')}</p>
        <p>{t('collection.counts', { pending: event.counts.pending, accepted: event.counts.accepted })}</p>
        <Link className="button-link" href={`/host/events/${event.id}/photos`}>
          {t('collection.moderate')}
        </Link>
        {phase === 'ended' ? (
          <>
            <button type="button" disabled={busy !== null} onClick={() => void download()}>
              {busy === 'download' ? t('collection.preparing') : t('collection.download')}
            </button>
            <p className="field-help">
              {event.deleteAfter
                ? t('collection.deleteAt', { time: formatDateTime(event.deleteAfter, locale, event.timezone) })
                : t('collection.deleteSoon', { days: LIMITS.retentionDays })}
            </p>
          </>
        ) : (
          <p className="field-help">{t('collection.afterEvent', { days: LIMITS.retentionDays })}</p>
        )}
      </section>

      {event.cohosts ? (
        <section className="panel cleanup-panel">
          <p className="status-label">{t('cohosts.title')}</p>
          <p>{t('cohosts.help')}</p>
          <ul className="plain-list">
            {event.cohosts.map((email) => (
              <li key={email}>
                <span>{email}</span>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy !== null}
                  onClick={() => void run('cohost', () => api.events.cohost(event.id, email, false))}
                >
                  {t('common.remove')}
                </button>
              </li>
            ))}
          </ul>
          <form className="copy-row" onSubmit={addCohost}>
            <input
              type="email"
              required
              aria-label={t('cohosts.email')}
              placeholder={t('cohosts.email')}
              value={cohost}
              onChange={(change) => setCohost(change.target.value)}
            />
            <button type="submit" disabled={busy !== null}>
              {t('common.add')}
            </button>
          </form>
        </section>
      ) : null}
    </aside>
  )
}

function ManageEvent({ id }: Readonly<{ id: string }>) {
  const { t } = useI18n()
  const event = useResource(() => api.events.get(id), [id])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  // Re-mount the form after each save so it reflects normalized server values.
  const [formVersion, setFormVersion] = useState(0)

  async function save(settings: EventSettings, confirmDeletions?: number) {
    setBusy(true)
    setNotice(null)
    try {
      // Availability is toggled from the sidebar; never overwrite it from a stale form.
      const { enabled, ...changes } = settings
      void enabled
      event.setData(await api.events.update(id, { ...changes, confirmDeletions }))
      setFormVersion((version) => version + 1)
      setNotice({ kind: 'notice', text: t('editor.saved') })
    } catch (error) {
      // Rescheduling may delete preloaded photos; the server reports the exact count first.
      if (error instanceof ApiError && error.code === 'confirmation_required' && error.detail?.count) {
        if (window.confirm(t('editor.confirmPreloadDeletion', { count: error.detail.count }))) {
          return await save(settings, error.detail.count)
        }
      } else {
        setNotice({ kind: 'error', text: scheduleAwareError(t, error) })
      }
    } finally {
      setBusy(false)
    }
  }

  if (!event.data) {
    return (
      <main className="host-main">
        {event.error ? <Message notice={{ kind: 'error', text: errorMessage(t, event.error) }} /> : <p className="loading-copy">{t('common.loading')}</p>}
      </main>
    )
  }

  const detail = event.data
  return (
    <main className="host-main editor-layout">
      <section>
        <Link className="back-link" href="/host/events">
          {t('common.backEvents')}
        </Link>
        <p className="eyebrow">{t('editor.manageEyebrow')}</p>
        <div className="editor-title-row">
          <h1 className="page-title">{detail.internalName}</h1>
          <EventBadges phase={eventPhase(detail)} enabled={detail.enabled} role={detail.role} />
        </div>
        <Message notice={notice} />
        <EventForm
          key={formVersion}
          initial={detail}
          scheduleLocked={eventPhase(detail) === 'ended'}
          busy={busy}
          submitLabel={t('editor.save')}
          onSubmit={(settings) => void save(settings)}
        />
      </section>
      <Sidebar event={detail} onChange={event.setData} />
    </main>
  )
}

export default function EventEditorPage({ id }: Readonly<{ id?: string }>) {
  return <HostShell>{id ? <ManageEvent id={id} /> : <CreateEvent />}</HostShell>
}
