import { useEffect, useRef, useState, type MutableRefObject } from 'react'

import { getShowSnapshot, type CachedRead, type ShowEvent } from './api'

const POLL_INTERVAL_MS = 5_000
const ROTATION_INTERVAL_MS = 8_000

type CachedPhoto = CachedRead & Readonly<{ url: string }>

function showToken(): string {
  return window.location.hash.startsWith('#') ? window.location.hash.slice(1) : ''
}

function shuffled(ids: readonly string[], previous: string | null): string[] {
  const result = [...ids]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    const current = result[index]
    const swap = result[swapIndex]
    if (current !== undefined && swap !== undefined) {
      ;[result[index], result[swapIndex]] = [swap, current]
    }
  }
  if (result.length > 1 && result[0] === previous) {
    const first = result[0]
    const second = result[1]
    if (first !== undefined && second !== undefined) {
      ;[result[0], result[1]] = [second, first]
    }
  }
  return result
}

function nextPhotoId(
  ids: readonly string[],
  previous: string | null,
  queue: MutableRefObject<string[]>,
): string | null {
  if (ids.length === 0) return null
  const available = new Set(ids)
  queue.current = queue.current.filter((id) => available.has(id))
  if (queue.current.length === 0) queue.current = shuffled(ids, previous)
  return queue.current.shift() ?? null
}

function unavailableMessage(event: ShowEvent | null): string {
  if (event?.status === 'draft') return 'This event has not started yet.'
  return 'This slideshow link is unavailable. Ask the host for the current link.'
}

export function ShowPage() {
  const token = showToken()
  const cache = useRef(new Map<string, CachedPhoto>())
  const rotationQueue = useRef<string[]>([])
  const failures = useRef(0)
  const hasSnapshot = useRef(false)
  const [event, setEvent] = useState<ShowEvent | null>(null)
  const [photos, setPhotos] = useState<readonly CachedPhoto[]>([])
  const [currentPhotoId, setCurrentPhotoId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [connectionWarning, setConnectionWarning] = useState(false)

  useEffect(() => {
    if (!token) {
      setLoading(false)
      setUnavailable(true)
      return
    }

    let cancelled = false
    let polling = false
    async function poll() {
      if (polling) return
      polling = true
      try {
        const cachedReads = [...cache.current.values()].map(({ expiresAt, id }) => ({ expiresAt, id }))
        const snapshot = await getShowSnapshot(token, cachedReads)
        if (cancelled) return

        failures.current = 0
        hasSnapshot.current = true
        setConnectionWarning(false)
        setEvent(snapshot.event)
        const nextCache = new Map<string, CachedPhoto>()
        for (const photo of snapshot.photos) {
          const previous = cache.current.get(photo.id)
          if (photo.readUrl && photo.readUrlExpiresAt) {
            nextCache.set(photo.id, {
              expiresAt: photo.readUrlExpiresAt,
              id: photo.id,
              url: photo.readUrl,
            })
          } else if (previous && Date.parse(previous.expiresAt) > Date.now()) {
            nextCache.set(photo.id, previous)
          }
        }
        cache.current = nextCache
        const nextPhotos = [...nextCache.values()]
        setPhotos(nextPhotos)
        setCurrentPhotoId((previous) =>
          previous && nextCache.has(previous)
            ? previous
            : nextPhotoId(
                nextPhotos.map((photo) => photo.id),
                previous,
                rotationQueue,
              ),
        )
        setUnavailable(snapshot.event.status === 'draft')
      } catch {
        if (cancelled) return
        failures.current += 1
        if (failures.current >= 2) setConnectionWarning(true)
        if (!hasSnapshot.current) setUnavailable(true)
      } finally {
        polling = false
        if (!cancelled) setLoading(false)
      }
    }

    void poll()
    const interval = window.setInterval(() => void poll(), POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [token])

  useEffect(() => {
    if (photos.length < 2 || event?.status !== 'live') return
    const interval = window.setInterval(() => {
      setCurrentPhotoId((previous) =>
        nextPhotoId(
          photos.map((photo) => photo.id),
          previous,
          rotationQueue,
        ),
      )
    }, ROTATION_INTERVAL_MS)
    return () => window.clearInterval(interval)
  }, [event?.status, photos])

  const currentPhoto = photos.find((photo) => photo.id === currentPhotoId) ?? null
  const title = event?.publicTitle ?? 'Private event'

  return (
    <main className="show-page">
      {currentPhoto && event?.status === 'live' ? (
        <img className="show-photo" src={currentPhoto.url} alt="Shared event photo" />
      ) : (
        <section className="show-message" role="status">
          <p className="eyebrow">EPPIC slideshow</p>
          <h1 className="page-title">
            {loading
              ? 'Opening slideshow…'
              : event?.status === 'ended'
                ? 'Thanks for sharing.'
                : unavailable
                  ? 'Slideshow unavailable'
                  : 'Waiting for photos'}
          </h1>
          {!loading && event?.status === 'live' && !unavailable ? (
            <>
              <p>{title}</p>
              <p>Accepted photos will appear here.</p>
            </>
          ) : null}
          {!loading && unavailable ? <p>{unavailableMessage(event)}</p> : null}
          {event?.status === 'ended' ? <p>{title}</p> : null}
        </section>
      )}
      {currentPhoto && event?.publicTitle ? <h1 className="show-title">{title}</h1> : null}
      {connectionWarning ? <p className="show-connection">Connection interrupted. Retrying…</p> : null}
    </main>
  )
}
