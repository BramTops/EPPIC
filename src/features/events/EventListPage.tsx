import { useEffect, useState } from 'react'

import { ApiError } from '../../lib/http'
import { useAuth } from '../auth/AuthProvider'
import { listEvents, type EventSummary } from './api'
import { HostShell } from './HostShell'

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
}

export function EventListPage() {
  const { session } = useAuth()
  const accessToken = session?.access_token
  const [events, setEvents] = useState<readonly EventSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!accessToken) return
    let cancelled = false

    void listEvents(accessToken)
      .then((nextEvents) => {
        if (!cancelled) setEvents(nextEvents)
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(
            reason instanceof ApiError ? reason.message : 'Events could not be loaded. Try again.',
          )
        }
      })

    return () => {
      cancelled = true
    }
  }, [accessToken])

  return (
    <HostShell>
      <main className="host-main">
        <div className="page-heading-row">
          <div>
            <p className="eyebrow">Host dashboard</p>
            <h1 className="page-title">Your events</h1>
          </div>
          <a className="button-link" href="/host/events/new">
            Create event
          </a>
        </div>

        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}

        {events === null && !error ? <p className="loading-copy">Loading events…</p> : null}

        {events?.length === 0 ? (
          <section className="panel empty-state">
            <h2>No events yet</h2>
            <p>Create the first event, then share its separate join and show links.</p>
            <a className="button-link" href="/host/events/new">
              Create your first event
            </a>
          </section>
        ) : null}

        {events && events.length > 0 ? (
          <div className="event-grid">
            {events.map((event) => (
              <article className="panel event-card" key={event.id}>
                <div className="event-card-topline">
                  <span className={`status-badge status-badge--${event.status}`}>{event.status}</span>
                  <time dateTime={event.createdAt}>{formatDate(event.createdAt)}</time>
                </div>
                <h2>{event.internalName}</h2>
                <p>{event.publicTitle ?? 'No public title'}</p>
                <a href={`/host/events/${event.id}`}>Manage event</a>
              </article>
            ))}
          </div>
        ) : null}
      </main>
    </HostShell>
  )
}
