import { useCallback, useEffect, useRef, useState } from 'react'

import { eventPhase } from '../../../shared/rules'
import { pickNextSlide } from '../../../shared/scheduler'
import type { ShowPhoto, ShowSnapshot } from '../../../shared/types'
import { useHash } from '../../app/router'
import { useI18n } from '../../i18n'
import { api, ApiError } from '../../lib/api'
import { formatTime } from '../../lib/time'
import { QrCode } from '../../ui/QrCode'

type CachedPhoto = ShowPhoto & Readonly<{ url: string; expiresAt: string }>
type Layers = Readonly<{ a: string | null; b: string | null; front: 'a' | 'b' }>

const POLL_MS = 4_000
const OFFLINE_WARNING_MS = 15_000

// The snapshot is authoritative: photos missing from a successful poll leave
// the rotation, while a failed poll changes nothing and playback continues
// from the in-memory cache.
export default function ShowPage() {
  const token = useHash()
  return <EventShow key={token} token={token} />
}

function EventShow({ token }: Readonly<{ token: string }>) {
  const { t, locale } = useI18n()
  const [snapshot, setSnapshot] = useState<ShowSnapshot | null>(null)
  const [unavailable, setUnavailable] = useState(!token)
  const [offlineSince, setOfflineSince] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now)
  const [layers, setLayers] = useState<Layers>({ a: null, b: null, front: 'a' })
  const photos = useRef(new Map<string, CachedPhoto>())
  const history = useRef<string[]>([])
  const shownSincePoll = useRef<string[]>([])
  const current = useRef<string | null>(null)
  const slideMs = useRef(8_000)
  const clockSkew = useRef(0)
  const playing = useRef(false)
  const advancing = useRef(false)

  const advance = useCallback(async () => {
    if (!playing.current || advancing.current) return
    advancing.current = true
    try {
    const candidates = [...photos.current.values()]
    const nextId = pickNextSlide(candidates, history.current)
    const photo = nextId ? photos.current.get(nextId) : undefined
    if (!photo) {
      current.current = null
      setLayers((value) => ({ ...value, a: null, b: null }))
      return
    }
    // Decode before swapping so the crossfade never reveals a half-loaded image.
    const image = new Image()
    image.src = photo.url
    try {
      await image.decode()
    } catch {
      photos.current.delete(photo.id)
      return
    }
    if (!playing.current || !photos.current.has(photo.id)) return
    current.current = photo.id
    history.current = [...history.current, photo.id].slice(-50)
    shownSincePoll.current.push(photo.id)
    photos.current.set(photo.id, { ...photo, displayCount: photo.displayCount + 1, lastShownAt: new Date().toISOString() })
    setLayers((value) => (value.front === 'a' ? { ...value, b: photo.url, front: 'b' } : { ...value, a: photo.url, front: 'a' }))
    } finally {
      advancing.current = false
    }
  }, [])

  useEffect(() => {
    if (!token) return
    let active = true
    let polling = false

    async function poll() {
      if (polling) return
      polling = true
      const shown = shownSincePoll.current.splice(0, 100)
      try {
        const cached = [...photos.current.values()].slice(0, 2000).map(({ id, expiresAt }) => ({ id, expiresAt }))
        const next = await api.show(token, cached, shown)
        if (!active) return
        const merged = new Map<string, CachedPhoto>()
        for (const photo of next.photos) {
          const previous = photos.current.get(photo.id)
          if (photo.url && photo.expiresAt) merged.set(photo.id, { ...photo, url: photo.url, expiresAt: photo.expiresAt })
          else if (previous) merged.set(photo.id, { ...previous, displayCount: photo.displayCount, lastShownAt: photo.lastShownAt })
        }
        photos.current = merged
        clockSkew.current = Date.parse(next.serverTime) - Date.now()
        playing.current = next.phase === 'live'
        slideMs.current = next.display.slideSeconds * 1000
        setSnapshot(next)
        setOfflineSince(null)
        setUnavailable(false)
        // A deleted photo leaves the screen immediately instead of finishing its slot.
        if (next.phase === 'live' && (!current.current || !merged.has(current.current))) {
          // Clear deleted pixels before waiting on a replacement to decode.
          current.current = null
          setLayers({ a: null, b: null, front: 'a' })
          void advance()
        }
      } catch (error) {
        if (!active) return
        if (error instanceof ApiError && error.code === 'not_found') {
          playing.current = false
          photos.current.clear()
          setLayers({ a: null, b: null, front: 'a' })
          setUnavailable(true)
        }
        else {
          shownSincePoll.current.unshift(...shown.slice(-100))
          shownSincePoll.current = shownSincePoll.current.slice(-100)
          setOfflineSince((since) => since ?? Date.now())
        }
      } finally {
        polling = false
      }
    }

    void poll()
    const timer = window.setInterval(() => void poll(), POLL_MS)
    return () => {
      active = false
      playing.current = false
      window.clearInterval(timer)
    }
  }, [token, advance])

  // Cached scheduling remains authoritative even when the next poll is offline.
  const phase = snapshot ? eventPhase(snapshot.display, now + clockSkew.current) : null
  const live = phase === 'live' && !unavailable
  useEffect(() => {
    playing.current = live
    if (!live) return
    let timer: number | undefined
    let active = true
    const tick = () => {
      timer = window.setTimeout(async () => {
        await advance()
        if (active) tick()
      }, slideMs.current)
    }
    tick()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [live, advance])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000)
    // Keep the display awake while the slideshow is visible.
    let lock: WakeLockSentinel | null = null
    let active = true
    const requestLock = () => {
      if (document.visibilityState === 'visible') {
        navigator.wakeLock?.request('screen').then((sentinel) => {
          if (active) lock = sentinel
          else void sentinel.release()
        }, () => undefined)
      }
    }
    requestLock()
    document.addEventListener('visibilitychange', requestLock)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', requestLock)
      void lock?.release()
    }
  }, [])

  const display = snapshot?.display
  const hasPhoto = live && (layers.a !== null || layers.b !== null)
  const title = display?.publicTitle ? (
    <h1 className={`show-overlay show-overlay--title show-text show-text--${display.titleStyle} show-effect--${display.titleEffect}`}>
      {display.publicTitle}
    </h1>
  ) : null
  const subtitle = display?.publicSubtitle ? (
    <p
      className={`show-overlay show-overlay--subtitle show-text show-text--sub show-text--${display.subtitleStyle} show-effect--${display.subtitleEffect}`}
    >
      {display.publicSubtitle}
    </p>
  ) : null

  let message: string | null = null
  if (unavailable) message = t('show.unavailable')
  else if (!snapshot) message = t('show.opening')
  else if (phase === 'upcoming') message = t('show.startsAt', { time: formatTime(snapshot.display.startsAt, locale) })
  else if (phase === 'ended') message = t('show.thanks')
  else if (!hasPhoto) message = t('show.waiting')

  return (
    <main
      className="show-page"
      onClick={() => !document.fullscreenElement && document.documentElement.requestFullscreen?.().catch(() => undefined)}
    >
      {(['a', 'b'] as const).map((layer) =>
        layers[layer] ? (
          <img
            key={layer}
            className={`show-photo${live && layers.front === layer ? ' is-front' : ''}`}
            src={layers[layer]!}
            alt=""
          />
        ) : null,
      )}

      {message ? (
        <section className="show-message" role="status">
          <p className="eyebrow">EPPIC</p>
          <p className="show-message-text">{message}</p>
        </section>
      ) : null}

      {!unavailable ? title : null}
      {!unavailable ? subtitle : null}

      {live && snapshot?.joinUrl ? (
        <aside className="show-overlay show-overlay--invite">
          {snapshot.display.inviteMode !== 'url' ? <QrCode value={snapshot.joinUrl} label={t('show.inviteQr')} /> : null}
          <span>{t('show.invite')}</span>
          {snapshot.display.inviteMode !== 'qr' ? <span className="show-invite-url">{snapshot.joinUrl.replace(/^https?:\/\//, '')}</span> : null}
        </aside>
      ) : null}

      {offlineSince && now - offlineSince > OFFLINE_WARNING_MS ? (
        <span className="show-offline" role="status" aria-label={t('show.offline')} title={t('show.offline')}>
          ⚠
        </span>
      ) : null}
    </main>
  )
}
