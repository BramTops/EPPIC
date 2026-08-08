import { useEffect, useState } from 'react'

import { ApiError } from '../../lib/http'
import { useAuth } from '../auth/AuthProvider'
import { getEvent, type EventDetail } from '../events/api'
import { HostShell } from '../events/HostShell'
import { listPhotos, type PhotoSummary } from './api'

function errorMessage(reason: unknown): string {
  return reason instanceof ApiError ? reason.message : 'The photo list failed. Try again.'
}

function formatBytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString()} KB`
}

export function PhotoListPage({ eventId }: Readonly<{ eventId: string }>) {
  const { session } = useAuth()
  const accessToken = session?.access_token
  const [event, setEvent] = useState<EventDetail | null>(null)
  const [photos, setPhotos] = useState<readonly PhotoSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshVersion, setRefreshVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!accessToken) return
    let cancelled = false
    setLoading(true)
    setError(null)

    void Promise.all([getEvent(accessToken, eventId), listPhotos(accessToken, eventId)])
      .then(([loadedEvent, loadedPhotos]) => {
        if (cancelled) return
        setEvent(loadedEvent)
        setPhotos(loadedPhotos)
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(errorMessage(reason))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [accessToken, eventId, refreshVersion])

  return (
    <HostShell>
      <main className="host-main">
        <a className="back-link" href={`/host/events/${eventId}`}>
          Back to event
        </a>
        <div className="page-heading-row photo-heading-row">
          <div>
            <p className="eyebrow">Uploaded photos</p>
            <h1 className="page-title">{event?.internalName ?? 'Event photos'}</h1>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => setRefreshVersion((version) => version + 1)}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}

        {!loading && !error && photos.length === 0 ? (
          <section className="panel empty-state">
            <h2>No uploaded photos yet</h2>
            <p>Finalized guest uploads will appear here. Reserved or failed uploads stay hidden.</p>
          </section>
        ) : null}

        {photos.length > 0 ? (
          <section className="photo-grid" aria-label="Uploaded photos">
            {photos.map((photo) => (
              <article className="panel photo-card" key={photo.id}>
                <div className="photo-card-topline">
                  <span className={`status-badge status-badge--${photo.status}`}>
                    {photo.status}
                  </span>
                  <time dateTime={photo.createdAt}>
                    {new Date(photo.createdAt).toLocaleString()}
                  </time>
                </div>
                <dl>
                  <div>
                    <dt>Dimensions</dt>
                    <dd>
                      {photo.width} × {photo.height}
                    </dd>
                  </div>
                  <div>
                    <dt>WebP size</dt>
                    <dd>{formatBytes(photo.byteSize)}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </section>
        ) : null}

        <p className="photo-milestone-note">
          Image previews and moderation controls arrive with the slideshow milestone.
        </p>
      </main>
    </HostShell>
  )
}
