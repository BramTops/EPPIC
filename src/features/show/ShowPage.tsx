import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { eventPhase } from '../../../shared/rules'
import { pickNextSlide } from '../../../shared/scheduler'
import type { ShowPhoto, ShowSnapshot } from '../../../shared/types'
import { useHash } from '../../app/router'
import { useI18n } from '../../i18n'
import { api, ApiError } from '../../lib/api'
import { formatTime } from '../../lib/time'
import { Icon } from '../../ui/Icon'
import { QrCode } from '../../ui/QrCode'
import { useForcedTheme } from '../../ui/theme'
import './show.css'

type CachedPhoto = ShowPhoto & Readonly<{ url: string; expiresAt: string }>
type ShowImageStyle = CSSProperties & Readonly<{ '--drift'?: string; '--ratio'?: number }>
/** A decoded slide: its aspect ratio decides cover vs contained, `seq` restarts per-slide animations. */
type Slide = Readonly<{ url: string; ratio: number; seq: number }>
type Layers = Readonly<{ a: Slide | null; b: Slide | null; front: 'a' | 'b' }>

const POLL_MS = 4_000
const OFFLINE_WARNING_MS = 15_000
const IDLE_CURSOR_MS = 3_000
// Photos within ~15% of the screen's aspect ratio fill it (slight crop); others are contained on a blurred copy.
const COVER_TOLERANCE = 0.15

function emphasise(text: string): ReactNode {
  const at = text.trimEnd().lastIndexOf(' ')
  if (at <= 0) return <strong>{text}</strong>
  return (
    <>
      {text.slice(0, at + 1)}
      <strong>{text.slice(at + 1)}</strong>
    </>
  )
}

// The snapshot is authoritative: photos missing from a successful poll leave
// the rotation, while a failed poll changes nothing and playback continues
// from the in-memory cache.
export default function ShowPage() {
  const token = useHash()
  useForcedTheme('dark')
  return <EventShow key={token} token={token} />
}

function EventShow({ token }: Readonly<{ token: string }>) {
  const { t, locale } = useI18n()
  const [snapshot, setSnapshot] = useState<ShowSnapshot | null>(null)
  const [unavailable, setUnavailable] = useState(!token)
  const [offlineSince, setOfflineSince] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now)
  const [layers, setLayers] = useState<Layers>({ a: null, b: null, front: 'a' })
  const [screenRatio, setScreenRatio] = useState(() => window.innerWidth / window.innerHeight)
  const [idle, setIdle] = useState(false)
  const photos = useRef(new Map<string, CachedPhoto>())
  const history = useRef<string[]>([])
  const shownSincePoll = useRef<string[]>([])
  const current = useRef<string | null>(null)
  const slideMs = useRef(8_000)
  const clockSkew = useRef(0)
  const playing = useRef(false)
  const advancing = useRef(false)
  const sequence = useRef(0)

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
    const slide: Slide = { url: photo.url, ratio: image.naturalWidth / image.naturalHeight || 16 / 9, seq: ++sequence.current }
    setLayers((value) => (value.front === 'a' ? { ...value, b: slide, front: 'b' } : { ...value, a: slide, front: 'a' }))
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

  // Track the screen shape (cover vs contained) and hide the cursor once the pointer rests.
  useEffect(() => {
    let timer = window.setTimeout(() => setIdle(true), IDLE_CURSOR_MS)
    const resize = () => setScreenRatio(window.innerWidth / window.innerHeight)
    const wake = () => {
      setIdle(false)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setIdle(true), IDLE_CURSOR_MS)
    }
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', wake)
    window.addEventListener('pointerdown', wake)
    window.addEventListener('keydown', wake)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', wake)
      window.removeEventListener('pointerdown', wake)
      window.removeEventListener('keydown', wake)
    }
  }, [])

  const display = snapshot?.display
  const hasPhoto = live && (layers.a !== null || layers.b !== null)
  const front = layers[layers.front]
  const fills = (slide: Slide) => Math.abs(Math.log(slide.ratio / screenRatio)) < COVER_TOLERANCE
  const slideSeconds = display?.slideSeconds ?? 8

  const title = display?.publicTitle ? (
    <h1 className={`show-title show-text show-text--${display.titleStyle} show-effect--${display.titleEffect}`}>{display.publicTitle}</h1>
  ) : null
  const subtitle = display?.publicSubtitle ? (
    <p className={`show-subtitle show-text show-text--sub show-text--${display.subtitleStyle} show-effect--${display.subtitleEffect}`}>
      {display.publicSubtitle}
    </p>
  ) : null

  let message: string | null = null
  if (unavailable) message = t('show.unavailable')
  else if (!snapshot) message = t('show.opening')
  else if (phase === 'upcoming') message = t('show.startsAt', { time: formatTime(snapshot.display.startsAt, locale) })
  else if (phase === 'ended') message = t('show.thanks')
  else if (!hasPhoto) message = t('show.waiting')

  const inviteMode = snapshot?.display.inviteMode
  const joinUrl = live ? snapshot?.joinUrl : null

  return (
    <main
      className="show"
      data-idle={idle}
      data-fit={hasPhoto && front && !fills(front) ? 'contain' : 'cover'}
      onClick={() => !document.fullscreenElement && document.documentElement.requestFullscreen?.().catch(() => undefined)}
    >
      {/* Both layers stay mounted so the incoming one always fades in over the outgoing one. */}
      {(['a', 'b'] as const).map((layer) => {
        const slide = layers[layer]
        const cover = slide ? fills(slide) : false
        return (
          <div key={layer} className={`show-slide${live && layers.front === layer ? ' is-front' : ''}`} aria-hidden="true">
            {slide && !cover ? <img key={`b${slide.seq}`} className="show-backdrop" src={slide.url} alt="" /> : null}
            {slide ? (
              <img
                key={`p${slide.seq}`}
                className={cover ? `show-photo show-photo--cover show-photo--drift${slide.seq % 2}` : 'show-photo show-photo--contain'}
                style={
                  (cover
                    ? { '--drift': `${slideSeconds + 3}s` }
                    : { '--ratio': slide.ratio }) as ShowImageStyle
                }
                src={slide.url}
                alt=""
              />
            ) : null}
          </div>
        )
      })}
      <div className="show-vignette" aria-hidden="true" />

      {message ? (
        <>
          <div className="show-glow" aria-hidden="true" />
          <section className="show-message" role="status">
            <span className="brand">
              <span className="brand-mark" aria-hidden="true">
                E
              </span>
              <span>EPPIC</span>
            </span>
            <p className="show-message-text">{emphasise(message)}</p>
          </section>
        </>
      ) : null}

      {!unavailable && (title || subtitle) ? (
        <header className="show-heading">
          {title}
          {subtitle}
        </header>
      ) : null}

      {joinUrl ? (
        <aside className={`show-invite show-invite--${inviteMode}`}>
          {inviteMode !== 'url' ? (
            <div className="show-qr">
              <QrCode value={joinUrl} label={t('show.inviteQr')} />
            </div>
          ) : null}
          <div className="show-invite-text">
            <b>{t('show.invite')}</b>
            <span className="show-invite-hint">{t(inviteMode === 'url' ? 'show.inviteHintUrl' : 'show.inviteHint')}</span>
            {inviteMode !== 'qr' ? <span className="show-invite-url">{joinUrl.replace(/^https?:\/\//, '')}</span> : null}
          </div>
        </aside>
      ) : null}

      {hasPhoto && front ? (
        <div className="show-progress" aria-hidden="true">
          <span key={front.seq} style={{ animationDuration: `${slideSeconds}s` }} />
        </div>
      ) : null}

      {offlineSince && now - offlineSince > OFFLINE_WARNING_MS ? (
        <span className="chip chip--glass show-offline" role="status" aria-label={t('show.offline')} title={t('show.offline')}>
          <Icon name="wifiOff" size="sm" />
          {t('show.reconnecting')}
        </span>
      ) : null}
    </main>
  )
}
