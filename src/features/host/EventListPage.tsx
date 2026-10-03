import { eventPhase } from '../../../shared/rules'
import { Link } from '../../app/router'
import { useI18n } from '../../i18n'
import { errorMessage } from '../../i18n/errors'
import { api } from '../../lib/api'
import { formatDateTime } from '../../lib/time'
import { useResource } from '../../lib/use-resource'
import { HostShell } from './HostShell'
import { EventBadges } from './badges'

function EventList() {
  const { t, locale } = useI18n()
  const events = useResource(() => api.events.list(), [], 30_000)

  return (
    <main className="host-main">
      <div className="page-heading-row">
        <div>
          <p className="eyebrow">{t('events.eyebrow')}</p>
          <h1 className="page-title">{t('events.title')}</h1>
        </div>
        <Link className="button-link" href="/host/events/new">
          {t('events.create')}
        </Link>
      </div>

      {events.error ? (
        <p className="form-error" role="alert">
          {errorMessage(t, events.error)}
        </p>
      ) : null}
      {!events.data && !events.error ? <p className="loading-copy">{t('common.loading')}</p> : null}

      {events.data?.length === 0 ? (
        <section className="panel empty-state">
          <h2>{t('events.emptyTitle')}</h2>
          <p>{t('events.emptyLede')}</p>
          <Link className="button-link" href="/host/events/new">
            {t('events.createFirst')}
          </Link>
        </section>
      ) : null}

      {events.data && events.data.length > 0 ? (
        <div className="event-grid">
          {events.data.map((event) => (
            <article className="panel event-card" key={event.id}>
              <div className="event-card-topline">
                <EventBadges phase={eventPhase(event)} enabled={event.enabled} role={event.role} />
                <time dateTime={event.startsAt}>{formatDateTime(event.startsAt, locale, event.timezone)}</time>
              </div>
              <h2>{event.internalName}</h2>
              <p>{event.publicTitle ?? t('events.noPublicTitle')}</p>
              <div className="event-card-links">
                <Link href={`/host/events/${event.id}`}>{t('events.manage')}</Link>
                <Link href={`/host/events/${event.id}/photos`}>
                  {event.pendingCount > 0 ? t('events.pending', { count: event.pendingCount }) : t('events.photos')}
                </Link>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </main>
  )
}

export default function EventListPage() {
  return (
    <HostShell>
      <EventList />
    </HostShell>
  )
}
