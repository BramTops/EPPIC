import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'

import { eventPhase, type EventPhase } from '../../../shared/rules'
import type { EventDetail, EventSummary, HostPhoto } from '../../../shared/types'
import { Link } from '../../app/router'
import { useI18n } from '../../i18n'
import { errorMessage } from '../../i18n/errors'
import { api } from '../../lib/api'
import { formatDateTime } from '../../lib/time'
import { useResource, type Resource } from '../../lib/use-resource'
import { Icon } from '../../ui/Icon'
import { QrCode } from '../../ui/QrCode'
import { HostAppBar, HostShell, useHostEvents } from './HostShell'
import { mostRelevantEvent } from './PhotosShortcutPage'
import { EventBadges, timeAgo } from './badges'
import './events.css'

const POLL_MS = 30_000
const DAY = 86_400_000

const stagger = (index: number) => ({ '--i': Math.min(index, 10) }) as CSSProperties

const desktopQuery = () => matchMedia('(min-width: 900px)')
function subscribeDesktop(listener: () => void) {
  const query = desktopQuery()
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}
/** The side column only exists on desktop; phones skip its requests. */
const useDesktop = () => useSyncExternalStore(subscribeDesktop, () => desktopQuery().matches)

type Insight = Readonly<{ photos: Resource<HostPhoto[]>; detail: Resource<EventDetail | undefined> }>

/** Recent photos (for thumbnails and the feed) and links (slideshow, join QR) of one event. */
function useInsight(id: string | undefined): Insight {
  const photos = useResource(() => (id ? api.photos.list(id) : Promise.resolve([])), [id], POLL_MS)
  const detail = useResource(() => (id ? api.events.get(id) : Promise.resolve(undefined)), [id])
  return { photos, detail }
}

const newest = (photos: readonly HostPhoto[] | undefined, count: number) =>
  [...(photos ?? [])].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, count)

/** Public title in light weight with the internal name emphasised. */
function EventTitle({ event }: Readonly<{ event: EventSummary }>) {
  const lead = event.publicTitle && event.publicTitle !== event.internalName ? event.publicTitle : null
  return (
    <>
      {lead ? <span>{lead} </span> : null}
      <strong>{event.internalName}</strong>
    </>
  )
}

function Spotlight({ event, insight, index }: Readonly<{ event: EventSummary; insight: Insight; index: number }>) {
  const { t, locale } = useI18n()
  const thumbs = newest(insight.photos.data, 3)
  const until = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: event.timezone }).format(new Date(event.endsAt))
  const showUrl = insight.detail.data?.showUrl
  const titleId = `events-spot-${event.id}`

  return (
    <section className="tile tile--coral events-spot rise" style={stagger(index + 1)} aria-labelledby={titleId}>
      <div className="events-spot-top">
        <span className="chip chip--glass">
          <span className="dot dot--pulse" aria-hidden="true" />
          {t('events.liveNow')}
        </span>
        <span className="chip chip--glass">{t(event.role === 'owner' ? 'role.owner' : 'role.cohost')}</span>
      </div>
      <div className="events-spot-row">
        <h2 id={titleId}>
          <EventTitle event={event} />
        </h2>
        <p className="events-spot-pending">
          <span className="num">{event.pendingCount}</span>
          <small>{t('events.awaiting')}</small>
        </p>
      </div>
      <div className="events-spot-row">
        <p className="events-spot-meta">
          <Icon name="clock" size="sm" />
          <span>{[t('events.until', { time: until }), event.publicSubtitle].filter(Boolean).join(' · ')}</span>
        </p>
        {thumbs.length > 0 ? (
          <span className="events-stack" aria-hidden="true">
            {thumbs.map((photo) => (
              <img key={photo.id} src={photo.thumbUrl} alt="" />
            ))}
          </span>
        ) : null}
      </div>
      <div className="events-spot-actions">
        <Link className="btn events-spot-review" href={`/host/events/${event.id}/photos`}>
          <Icon name="check" size="sm" />
          {t('events.review')}
        </Link>
        {showUrl ? (
          <a className="btn btn--glass" href={showUrl} target="_blank" rel="noreferrer">
            <Icon name="screen" size="sm" />
            {t('events.slideshow')}
            <span className="visually-hidden"> ({t('events.newTab')})</span>
          </a>
        ) : (
          <button type="button" className="btn btn--glass" disabled>
            <Icon name="screen" size="sm" />
            {t('events.slideshow')}
          </button>
        )}
      </div>
    </section>
  )
}

/** Spotlights beyond the first load their own photos and links. */
function FetchedSpotlight({ event, index }: Readonly<{ event: EventSummary; index: number }>) {
  return <Spotlight event={event} insight={useInsight(event.id)} index={index} />
}

function Cover({ event, phase }: Readonly<{ event: EventSummary; phase: EventPhase }>) {
  const { locale } = useI18n()
  const [failed, setFailed] = useState<string | null>(null)
  const start = new Date(event.startsAt)
  const day = new Intl.DateTimeFormat(locale, { day: '2-digit', timeZone: event.timezone }).format(start)
  const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: event.timezone }).format(start).replace(/\.$/, '')
  const cover = event.coverUrl && failed !== event.coverUrl ? event.coverUrl : null

  return (
    <div className={`events-cover events-cover--${phase}`}>
      {cover ? <img src={cover} alt="" loading="lazy" onError={() => setFailed(cover)} /> : <Icon name="image" size="lg" />}
      <time className="events-date" dateTime={event.startsAt}>
        <span aria-hidden="true">
          <b>{day}</b>
          {month}
        </span>
        <span className="visually-hidden">{formatDateTime(event.startsAt, locale, event.timezone)}</span>
      </time>
    </div>
  )
}

type Download = Readonly<{ id: string; error?: string }>

function EventCard({
  event,
  index,
  now,
  download,
  onDownload,
}: Readonly<{ event: EventSummary; index: number; now: number; download: Download | null; onDownload: (id: string) => void }>) {
  const { t } = useI18n()
  const phase = eventPhase(event, now)
  const ended = phase === 'ended'
  const daysLeft = event.deleteAfter ? Math.ceil((Date.parse(event.deleteAfter) - now) / DAY) : null
  const preparing = download?.id === event.id && !download.error
  const subtitle = event.publicTitle ? [event.publicTitle, event.publicSubtitle].filter(Boolean).join(' · ') : null

  return (
    <article className="card events-card rise" style={stagger(index)}>
      <Cover event={event} phase={phase} />
      <div className="events-card-body">
        <EventBadges phase={phase} enabled={event.enabled} role={event.role}>
          {ended && daysLeft !== null ? (
            <span className="chip chip--amber">
              <Icon name="clock" size="sm" />
              {daysLeft <= 0 ? t('events.deleteToday') : daysLeft === 1 ? t('events.deleteTomorrow') : t('events.deleteIn', { count: daysLeft })}
            </span>
          ) : null}
        </EventBadges>
        <h3>{event.internalName}</h3>
        <p className={subtitle ? 'events-card-sub' : 'events-card-sub is-empty'}>{subtitle ?? t('events.noPublicTitle')}</p>
        <div className="events-links">
          <Link href={`/host/events/${event.id}`}>
            <Icon name="settings" size="sm" />
            {t('events.manage')}
          </Link>
          {!ended || event.pendingCount > 0 ? (
            <Link href={`/host/events/${event.id}/photos`} className={event.pendingCount > 0 ? 'is-hot' : undefined}>
              <Icon name="images" size="sm" />
              {t('events.photos')}
              {event.pendingCount > 0 ? (
                <>
                  <span className="count-badge" aria-hidden="true">
                    {event.pendingCount}
                  </span>
                  <span className="visually-hidden">{t('host.pending', { count: event.pendingCount })}</span>
                </>
              ) : null}
            </Link>
          ) : null}
          {ended ? (
            <button type="button" className="is-hot" disabled={preparing} onClick={() => onDownload(event.id)}>
              <Icon name="download" size="sm" />
              {preparing ? t('events.preparing') : t('events.download')}
            </button>
          ) : null}
        </div>
        {download?.id === event.id && download.error ? (
          <p className="form-error events-card-error" role="alert">
            {download.error}
          </p>
        ) : null}
      </div>
    </article>
  )
}

function QrDialog({ url, onClose }: Readonly<{ url: string; onClose: () => void }>) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="events-qr"
      aria-labelledby="events-qr-title"
      onClose={onClose}
      onClick={(click) => {
        // The dialog element itself is only hit on the backdrop.
        if (click.target === click.currentTarget) dialog.current?.close()
      }}
    >
      <div className="events-qr-inner">
        <div className="events-qr-head">
          <h2 id="events-qr-title">{t('events.qrTitle')}</h2>
          <button type="button" className="icon-btn" aria-label={t('events.close')} onClick={() => dialog.current?.close()}>
            <Icon name="x" />
          </button>
        </div>
        <p className="muted">{t('events.qrLede')}</p>
        <QrCode value={url} label={t('links.qrLabel')} className="events-qr-code" />
        <p className="events-qr-url">{url}</p>
      </div>
    </dialog>
  )
}

function ShareCard({ insight }: Readonly<{ insight: Insight }>) {
  const { t } = useI18n()
  const [qrOpen, setQrOpen] = useState(false)
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const joinUrl = insight.detail.data?.joinUrl

  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy() {
    if (!joinUrl) return
    try {
      await navigator.clipboard.writeText(joinUrl)
      setCopied('ok')
    } catch {
      setCopied('failed')
    }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(null), 2_500)
  }

  return (
    <section className="card events-side-card rise" style={stagger(4)}>
      <h2>{t('events.share')}</h2>
      <button type="button" className="btn btn--ghost" disabled={!joinUrl} onClick={() => setQrOpen(true)}>
        <Icon name="qr" size="sm" />
        {t('events.showQr')}
      </button>
      <button type="button" className="btn btn--ghost" disabled={!joinUrl} onClick={() => void copy()}>
        <Icon name={copied === 'ok' ? 'check' : 'link'} size="sm" />
        {copied === 'ok' ? t('events.copied') : t('events.copyLink')}
      </button>
      <p className="events-copy-status" role="status">
        {copied === 'failed' ? t('links.copyFailed') : null}
      </p>
      {qrOpen && joinUrl ? <QrDialog url={joinUrl} onClose={() => setQrOpen(false)} /> : null}
    </section>
  )
}

function JustArrived({ event, insight }: Readonly<{ event: EventSummary; insight: Insight }>) {
  const { t, locale } = useI18n()
  const photos = insight.photos.data
  const now = Date.now()

  return (
    <section className="card events-side-card rise" style={stagger(3)}>
      <h2>{t('events.justArrived', { name: event.internalName })}</h2>
      {!photos ? (
        <div className="events-skel events-skel--feed" aria-hidden="true" />
      ) : photos.length === 0 ? (
        <p className="muted events-feed-empty">{t('events.feedEmpty')}</p>
      ) : (
        <ul className="events-feed">
          {newest(photos, 4).map((photo) => {
            const state = photo.status === 'pending' ? 'pending' : photo.groupId ? 'grouped' : 'accepted'
            const status = t(state === 'pending' ? 'status.pending' : state === 'grouped' ? 'events.grouped' : 'events.onScreen')
            return (
              <li key={photo.id}>
                <Link href={`/host/events/${event.id}/photos`}>
                  <img src={photo.thumbUrl} alt="" loading="lazy" />
                  <span>
                    {t(photo.hostUpload ? 'moderation.hostUpload' : 'events.guestPhoto')}
                    <small>
                      {status} · {timeAgo(photo.createdAt, locale, t('moderation.justNow'), now)}
                    </small>
                  </span>
                  <span className={`status-ring events-ring--${state}`} aria-hidden="true" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function EventList() {
  const { t } = useI18n()
  const events = useHostEvents()
  const desktop = useDesktop()
  const [download, setDownload] = useState<Download | null>(null)
  const { reload } = events

  // The shell loads the list once; this page keeps it fresh.
  useEffect(() => {
    const timer = window.setInterval(reload, POLL_MS)
    return () => window.clearInterval(timer)
  }, [reload])

  const now = Date.now()
  const all = events.data ?? []
  const focus = mostRelevantEvent(all, now)
  const spotlights = all
    .filter((event) => event.enabled && eventPhase(event, now) === 'live')
    .sort((a, b) => Number(b.id === focus?.id) - Number(a.id === focus?.id) || b.pendingCount - a.pendingCount)
  const focusIsSpotlight = spotlights[0] !== undefined && spotlights[0].id === focus?.id
  const insight = useInsight(focus && (desktop || focusIsSpotlight) ? focus.id : undefined)

  const spotlit = new Set(spotlights.map((event) => event.id))
  const byStart = (a: EventSummary, b: EventSummary) => Date.parse(a.startsAt) - Date.parse(b.startsAt)
  const inPhase = (phase: EventPhase) => all.filter((event) => eventPhase(event, now) === phase)
  const upcoming = inPhase('upcoming').sort(byStart)
  const ended = inPhase('ended').sort((a, b) => Date.parse(b.endsAt) - Date.parse(a.endsAt))
  const groups = [
    { phase: 'live' as const, items: inPhase('live').filter((event) => !spotlit.has(event.id)).sort(byStart) },
    { phase: 'upcoming' as const, items: upcoming },
    { phase: 'ended' as const, items: ended },
  ]

  async function startDownload(id: string) {
    setDownload({ id })
    try {
      const { url } = await api.photos.exportUrl(id)
      // Plain navigation streams the ZIP to disk instead of into page memory.
      window.location.assign(url)
      setDownload(null)
    } catch (reason) {
      setDownload({ id, error: errorMessage(t, reason) })
    }
  }

  let index = 1
  return (
    <main className="host-main events-page">
      <div className="host-heading rise">
        <h1 className="page-title">
          {t('events.titleLead')} <strong>{t('events.titleStrong')}</strong>
        </h1>
        <Link className="btn btn--primary events-create" href="/host/events/new">
          <Icon name="plus" size="sm" />
          {t('events.create')}
        </Link>
      </div>

      {events.error ? (
        <div className="form-error events-error" role="alert">
          <span>{errorMessage(t, events.error)}</span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={reload}>
            <Icon name="refresh" size="sm" />
            {t('common.refresh')}
          </button>
        </div>
      ) : null}

      {!events.data && !events.error ? (
        <div className="events-skeleton" role="status">
          <span className="visually-hidden">{t('common.loading')}</span>
          <div className="events-skel events-skel--spot" aria-hidden="true" />
          <div className="events-skel events-skel--card" aria-hidden="true" />
          <div className="events-skel events-skel--card" aria-hidden="true" />
        </div>
      ) : null}

      {events.data?.length === 0 ? (
        <section className="card events-empty rise" style={stagger(1)}>
          <span className="tile tile--coral events-empty-art" aria-hidden="true">
            <Icon name="sparkle" size="lg" />
          </span>
          <h2>{t('events.emptyTitle')}</h2>
          <p>{t('events.emptyLede')}</p>
          <Link className="btn btn--primary" href="/host/events/new">
            <Icon name="plus" size="sm" />
            {t('events.createFirst')}
          </Link>
        </section>
      ) : null}

      {all.length > 0 ? (
        <div className={focus ? 'events-layout has-side' : 'events-layout'}>
          <div className="events-main">
            <div className={spotlights.length > 0 ? 'events-tiles' : 'events-tiles is-quiet'}>
              {spotlights.length > 0 ? (
                <div className={spotlights.length > 1 ? 'events-spots is-multi' : 'events-spots'}>
                  {spotlights.map((event, position) =>
                    position === 0 && focusIsSpotlight ? (
                      <Spotlight key={event.id} event={event} insight={insight} index={position} />
                    ) : (
                      <FetchedSpotlight key={event.id} event={event} index={position} />
                    ),
                  )}
                </div>
              ) : null}
              <section className="tile tile--violet events-mini rise" style={stagger(2)}>
                <Icon name="calendar" size="lg" />
                <p>
                  <span className="num">{upcoming.length}</span>
                  {t('events.upcomingTile')}
                </p>
              </section>
              <section className="tile tile--cyan events-mini rise" style={stagger(3)}>
                <Icon name="images" size="lg" />
                <p>
                  <span className="num">{ended.length}</span>
                  {t('events.endedTile')}
                </p>
              </section>
            </div>

            {groups.map((group) =>
              group.items.length > 0 ? (
                <section key={group.phase} className="events-group" aria-labelledby={`events-group-${group.phase}`}>
                  <div className="events-group-head rise" style={stagger(index++)}>
                    <h2 id={`events-group-${group.phase}`}>{t(`phase.${group.phase}`)}</h2>
                    <span className="muted">
                      {group.phase === 'ended'
                        ? t('events.endedHint')
                        : group.items.length === 1
                          ? t('events.groupCountOne')
                          : t('events.groupCount', { count: group.items.length })}
                    </span>
                  </div>
                  <div className="events-cards">
                    {group.items.map((event) => (
                      <EventCard
                        key={event.id}
                        event={event}
                        index={index++}
                        now={now}
                        download={download}
                        onDownload={(id) => void startDownload(id)}
                      />
                    ))}
                  </div>
                </section>
              ) : null,
            )}
          </div>

          {focus && desktop ? (
            <aside className="events-side" aria-label={t('events.sideLabel')}>
              <JustArrived event={focus} insight={insight} />
              <ShareCard key={focus.id} insight={insight} />
            </aside>
          ) : null}
        </div>
      ) : null}
    </main>
  )
}

export default function EventListPage() {
  return (
    <HostShell>
      <HostAppBar />
      <EventList />
    </HostShell>
  )
}
