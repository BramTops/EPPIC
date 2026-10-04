import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'

import { eventPhase, LIMITS, type EventPhase } from '../../../shared/rules'
import type { EventDetail, EventSettings } from '../../../shared/types'
import { Link, navigate } from '../../app/router'
import { useI18n, type Translate } from '../../i18n'
import { errorMessage } from '../../i18n/errors'
import { api, ApiError } from '../../lib/api'
import { formatDateTime } from '../../lib/time'
import { useResource } from '../../lib/use-resource'
import { Icon, type IconName } from '../../ui/Icon'
import { QrCode } from '../../ui/QrCode'
import { EventBadges } from './badges'
import { defaultSettings, EventForm } from './EventForm'
import { HostAppBar, HostShell, initials } from './HostShell'
import './editor.css'

type Notice = Readonly<{ kind: 'error' | 'notice'; text: string }>
type Notify = (notice: Notice | null) => void

const PHASE_TONE: Record<EventPhase, 'coral' | 'violet' | 'cyan'> = { live: 'coral', upcoming: 'violet', ended: 'cyan' }

/** Feedback floats above the tab bar and save bar, so it is visible wherever the host scrolled to. */
function NoticeToast({ notice, onDismiss }: Readonly<{ notice: Notice | null; onDismiss: () => void }>) {
  const { t } = useI18n()
  useEffect(() => {
    if (notice?.kind !== 'notice') return
    const timer = window.setTimeout(onDismiss, 4500)
    return () => window.clearTimeout(timer)
  }, [notice, onDismiss])

  return (
    <div className="toast-stack editor-toasts" aria-live="polite">
      {notice ? (
        <div className={`toast editor-toast editor-toast--${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
          <Icon name={notice.kind === 'error' ? 'warning' : 'check'} size="sm" />
          <span>{notice.text}</span>
          {notice.kind === 'error' ? (
            <button type="button" onClick={onDismiss}>
              {t('editor.dismiss')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function useNotice() {
  const [notice, setNotice] = useState<Notice | null>(null)
  const dismiss = useCallback(() => setNotice(null), [])
  return { notice, setNotice, dismiss }
}

/** Mobile app bar: back to the event list, a two-line title and optional actions. */
function EditorAppBar({ eyebrow, title, children }: Readonly<{ eyebrow: string; title: string; children?: ReactNode }>) {
  const { t } = useI18n()
  return (
    <HostAppBar>
      <Link className="icon-btn" href="/host/events" aria-label={t('common.backEvents')}>
        <Icon name="back" />
      </Link>
      <span className="editor-appbar-title">
        <small>{eyebrow}</small>
        <b>{title}</b>
      </span>
      {children}
    </HostAppBar>
  )
}

function DesktopBack() {
  const { t } = useI18n()
  return (
    <Link className="back-link editor-back" href="/host/events">
      <Icon name="back" size="sm" />
      {t('common.backEvents')}
    </Link>
  )
}

function CreateEvent() {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const { notice, setNotice, dismiss } = useNotice()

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
    <>
      <EditorAppBar eyebrow={t('editor.newEyebrow')} title={t('host.create')} />
      <main className="host-main editor">
        <DesktopBack />
        <header className="editor-intro rise">
          <p className="eyebrow">{t('editor.newEyebrow')}</p>
          <h1 className="page-title">
            {t('editor.newTitleLead')} <strong>{t('editor.newTitleStrong')}</strong>
          </h1>
          <p className="lede compact">{t('editor.newLede')}</p>
        </header>
        <div className="editor-create">
          <EventForm initial={defaultSettings()} scheduleLocked={false} busy={busy} submitLabel={t('editor.create')} onSubmit={create} />
        </div>
      </main>
      <NoticeToast notice={notice} onDismiss={dismiss} />
    </>
  )
}

function scheduleAwareError(t: Translate, error: unknown): string {
  if (error instanceof ApiError && error.code === 'schedule_invalid' && error.detail?.issue) {
    return t(`schedule.${error.detail.issue}`, {
      hours: LIMITS.maxDurationMinutes / 60,
      weeks: LIMITS.createHorizonDays / 7,
    })
  }
  return errorMessage(t, error)
}

/** "in 3 days", "in 5 hours": the time left before the event's photos are deleted. */
function relativeTo(iso: string, locale: string): string {
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const minutes = (Date.parse(iso) - Date.now()) / 60_000
  if (Math.abs(minutes) >= 24 * 60) return format.format(Math.round(minutes / (24 * 60)), 'day')
  if (Math.abs(minutes) >= 60) return format.format(Math.round(minutes / 60), 'hour')
  return format.format(Math.round(minutes), 'minute')
}

function CardHead({ icon, tone, children }: Readonly<{ icon: IconName; tone: string; children: ReactNode }>) {
  return (
    <h2 className="aside-head">
      <span className={`form-card-icon form-card-icon--${tone}`} aria-hidden="true">
        <Icon name={icon} size="sm" />
      </span>
      {children}
    </h2>
  )
}

function EventHero({ event }: Readonly<{ event: EventDetail }>) {
  const { t, locale } = useI18n()
  const phase = eventPhase(event)
  const day = new Intl.DateTimeFormat(locale, { day: '2-digit', timeZone: event.timezone }).format(new Date(event.startsAt))
  const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: event.timezone }).format(new Date(event.startsAt))

  async function share() {
    // Phones get the native share sheet; elsewhere jump to the share card with its QR code.
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: event.publicTitle ?? event.internalName, url: event.joinUrl })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    const card = document.getElementById('editor-share')
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    card?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
    card?.focus({ preventScroll: true })
  }

  return (
    <section className={`panel editor-hero editor-hero--${phase} rise`} aria-labelledby="editor-title">
      <div className="editor-hero-top">
        <span className={`editor-date tile tile--${PHASE_TONE[phase]}`} aria-hidden="true">
          <b>{day}</b>
          {month}
        </span>
        <div className="editor-hero-text">
          <EventBadges phase={phase} enabled={event.enabled} role={event.role} />
          <h1 id="editor-title">{event.internalName}</h1>
          <p>{event.publicTitle ?? t('events.noPublicTitle')}</p>
        </div>
      </div>

      <p className="editor-when">
        <Icon name="clock" size="sm" />
        {t(`lifecycle.${phase}`, {
          start: formatDateTime(event.startsAt, locale, event.timezone),
          end: formatDateTime(event.endsAt, locale, event.timezone),
        })}
      </p>

      <ul className="stat-pills" aria-label={t('editor.stats')}>
        <li className="stat-pill stat-pill--pending">
          <b className="num">{event.counts.pending}</b>
          {t('editor.stat.pending')}
        </li>
        <li className="stat-pill stat-pill--accepted">
          <b className="num">{event.counts.accepted}</b>
          {t('editor.stat.accepted')}
        </li>
        <li className="stat-pill">
          <b className="num">{event.counts.total}</b>
          {t('editor.stat.total')}
        </li>
      </ul>

      <div className="editor-quick">
        <Link className="btn btn--primary" href={`/host/events/${event.id}/photos`}>
          <Icon name="images" size="sm" />
          {t('host.photos')}
        </Link>
        <a className="btn btn--ghost" href={event.showUrl} target="_blank" rel="noreferrer">
          <Icon name="screen" size="sm" />
          {t('editor.slideshow')}
        </a>
        <button type="button" className="btn btn--ghost" onClick={() => void share()}>
          <Icon name="link" size="sm" />
          {t('editor.share')}
        </button>
      </div>
    </section>
  )
}

function EventAside({ event, onChange, notify }: Readonly<{ event: EventDetail; onChange: (event: EventDetail) => void; notify: Notify }>) {
  const { t, locale } = useI18n()
  const [busy, setBusy] = useState<string | null>(null)
  const [cohost, setCohost] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const phase = eventPhase(event)

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(null), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function run(key: string, task: () => Promise<EventDetail | void>, success?: string) {
    setBusy(key)
    notify(null)
    try {
      const updated = await task()
      if (updated) onChange(updated)
      if (success) notify({ kind: 'notice', text: success })
    } catch (error) {
      notify({ kind: 'error', text: errorMessage(t, error) })
    } finally {
      setBusy(null)
    }
  }

  async function copy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(key)
      notify({ kind: 'notice', text: t('links.copied') })
    } catch {
      notify({ kind: 'error', text: t('links.copyFailed') })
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
    { key: 'join' as const, label: t('links.join'), url: event.joinUrl, icon: 'users' as const },
    { key: 'show' as const, label: t('links.show'), url: event.showUrl, icon: 'screen' as const },
  ]

  // Deletion countdown: the share of the retention period that is still left.
  const deadline = event.deleteAfter
  const retention = deadline ? Math.max(1, Date.parse(deadline) - Date.parse(event.endsAt)) : 1
  const left = deadline ? Math.min(1, Math.max(0, (Date.parse(deadline) - Date.now()) / retention)) : 1
  const urgent = deadline !== null && Date.parse(deadline) - Date.now() < 24 * 3_600_000

  return (
    <aside className="editor-aside">
      <section id="editor-share" className="panel aside-card" tabIndex={-1} aria-labelledby="editor-share-title">
        <CardHead icon="link" tone="cyan">
          <span id="editor-share-title">{t('links.title')}</span>
        </CardHead>
        {links.map((link) => (
          <div key={link.key} className="share-link">
            <label htmlFor={`${link.key}-link`}>
              <Icon name={link.icon} size="sm" />
              {link.label}
            </label>
            <div className="share-copy">
              <input id={`${link.key}-link`} readOnly value={link.url} onFocus={(focus) => focus.target.select()} />
              <button
                type="button"
                className={`btn btn--sm ${copied === link.key ? 'btn--green' : 'btn--violet'}`}
                onClick={() => void copy(link.key, link.url)}
              >
                <Icon name={copied === link.key ? 'check' : 'copy'} size="sm" />
                {t('links.copy')}
              </button>
            </div>
            <div className="share-actions">
              {link.key === 'join' ? (
                <details className="share-qr">
                  <summary className="btn btn--ghost btn--sm">
                    <Icon name="qr" size="sm" />
                    {t('links.qr')}
                  </summary>
                  <QrCode value={link.url} label={t('links.qrLabel')} className="qr-code share-qr-code" />
                </details>
              ) : (
                <a className="btn btn--ghost btn--sm" href={link.url} target="_blank" rel="noreferrer">
                  <Icon name="external" size="sm" />
                  {t('links.open')}
                </a>
              )}
              <button
                type="button"
                className="text-button share-rotate"
                disabled={busy !== null}
                onClick={() =>
                  window.confirm(t('links.rotateConfirm')) &&
                  void run(`rotate-${link.key}`, () => api.events.rotate(event.id, link.key), t('links.rotated'))
                }
              >
                <Icon name="refresh" size="sm" />
                {t('links.rotate')}
              </button>
            </div>
          </div>
        ))}
        <p className="field-help aside-help">
          <Icon name="lock" size="sm" />
          {t('links.help')}
        </p>
      </section>

      <section className="panel aside-card" aria-labelledby="editor-status-title">
        <CardHead icon="clock" tone="violet">
          <span id="editor-status-title">{t('lifecycle.title')}</span>
        </CardHead>
        {!event.enabled ? <p className="aside-note aside-note--warn">{t('lifecycle.disabledHelp')}</p> : null}
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          disabled={busy !== null}
          onClick={() =>
            void run('enabled', () => api.events.update(event.id, { enabled: !event.enabled }), t(event.enabled ? 'lifecycle.disabled' : 'lifecycle.enabled'))
          }
        >
          <Icon name={event.enabled ? 'lock' : 'play'} size="sm" />
          {t(event.enabled ? 'lifecycle.disable' : 'lifecycle.enable')}
        </button>

        <h3 className="aside-subhead">{t('collection.title')}</h3>
        {phase === 'ended' ? (
          <>
            {deadline ? (
              <div className="deadline">
                <span className={`chip ${urgent ? 'chip--coral' : 'chip--amber'}`}>
                  <Icon name="clock" size="sm" />
                  {t('collection.deletesIn', { relative: relativeTo(deadline, locale) })}
                </span>
                <span className="deadline-meter" aria-hidden="true">
                  <span className={urgent ? 'is-urgent' : undefined} style={{ width: `${left * 100}%` }} />
                </span>
              </div>
            ) : null}
            <button type="button" className="btn btn--cyan btn--block" disabled={busy !== null} onClick={() => void download()}>
              <Icon name="download" size="sm" />
              {busy === 'download' ? t('collection.preparing') : t('collection.download')}
            </button>
            <p className="field-help">
              {deadline
                ? t('collection.deleteAt', { time: formatDateTime(deadline, locale, event.timezone) })
                : t('collection.deleteSoon', { days: LIMITS.retentionDays })}
            </p>
          </>
        ) : (
          <p className="field-help">{t('collection.afterEvent', { days: LIMITS.retentionDays })}</p>
        )}
        <Link className="text-button" href={`/host/events/${event.id}/photos`}>
          <Icon name="images" size="sm" />
          {t('collection.moderate')}
          <Icon name="chevron" size="sm" />
        </Link>
      </section>

      {event.cohosts ? (
        <section className="panel aside-card" aria-labelledby="editor-cohosts-title">
          <CardHead icon="users" tone="coral">
            <span id="editor-cohosts-title">{t('cohosts.title')}</span>
          </CardHead>
          <p className="field-help">{t('cohosts.help')}</p>
          {event.cohosts.length > 0 ? (
            <ul className="cohost-list">
              {event.cohosts.map((email) => (
                <li key={email}>
                  <span className="avatar" aria-hidden="true">
                    {initials(email)}
                  </span>
                  <span className="cohost-email" title={email}>
                    {email}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`${t('common.remove')}: ${email}`}
                    disabled={busy !== null}
                    onClick={() => void run('cohost', () => api.events.cohost(event.id, email, false))}
                  >
                    <Icon name="x" size="sm" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <form className="share-copy cohost-form" onSubmit={addCohost}>
            <label htmlFor="cohost-email" className="visually-hidden">
              {t('cohosts.email')}
            </label>
            <input
              id="cohost-email"
              type="email"
              autoComplete="off"
              required
              placeholder={t('cohosts.email')}
              value={cohost}
              onChange={(change) => setCohost(change.target.value)}
            />
            <button type="submit" className="btn btn--violet btn--sm" disabled={busy !== null}>
              <Icon name="plus" size="sm" />
              {t('common.add')}
            </button>
          </form>
        </section>
      ) : null}

      {phase === 'live' ? (
        <section className="panel aside-card danger-zone" aria-labelledby="editor-danger-title">
          <CardHead icon="warning" tone="danger">
            <span id="editor-danger-title">{t('editor.dangerZone')}</span>
          </CardHead>
          <p className="field-help">{t('editor.endHelp')}</p>
          <button
            type="button"
            className="btn btn--danger btn--block"
            disabled={busy !== null}
            onClick={() => window.confirm(t('lifecycle.endConfirm')) && void run('end', () => api.events.end(event.id))}
          >
            <Icon name="x" size="sm" />
            {t('lifecycle.end')}
          </button>
        </section>
      ) : null}
    </aside>
  )
}

function ManageEvent({ id }: Readonly<{ id: string }>) {
  const { t } = useI18n()
  const event = useResource(() => api.events.get(id), [id])
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const { notice, setNotice, dismiss } = useNotice()
  // Re-mount the form after each save so it reflects normalized server values.
  const [formVersion, setFormVersion] = useState(0)

  async function save(settings: EventSettings, confirmDeletions?: number) {
    setBusy(true)
    setSaved(false)
    setNotice(null)
    try {
      // Availability is toggled from the sidebar; never overwrite it from a stale form.
      const { enabled, ...changes } = settings
      void enabled
      event.setData(await api.events.update(id, { ...changes, confirmDeletions }))
      setFormVersion((version) => version + 1)
      setSaved(true)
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

  const detail = event.data
  return (
    <>
      <EditorAppBar eyebrow={t('editor.manageEyebrow')} title={detail?.internalName ?? t('common.loading')}>
        {detail ? (
          <Link className="icon-btn" href={`/host/events/${detail.id}/photos`} aria-label={t('host.photos')}>
            <Icon name="images" />
          </Link>
        ) : null}
      </EditorAppBar>
      {!detail ? (
        <main className="host-main editor">
          <DesktopBack />
          {event.error ? (
            <p className="form-error" role="alert">
              {errorMessage(t, event.error)}
            </p>
          ) : (
            <p className="loading-copy">{t('common.loading')}</p>
          )}
        </main>
      ) : (
        <main className="host-main editor">
          <DesktopBack />
          <EventHero event={detail} />
          <div className="editor-layout">
            <EventForm
              key={formVersion}
              initial={detail}
              scheduleLocked={eventPhase(detail) === 'ended'}
              busy={busy}
              saved={saved}
              submitLabel={t('editor.save')}
              onSubmit={(settings) => void save(settings)}
            />
            <EventAside event={detail} onChange={event.setData} notify={setNotice} />
          </div>
        </main>
      )}
      <NoticeToast notice={notice} onDismiss={dismiss} />
    </>
  )
}

export default function EventEditorPage({ id }: Readonly<{ id?: string }>) {
  return <HostShell>{id ? <ManageEvent id={id} /> : <CreateEvent />}</HostShell>
}
