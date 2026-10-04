import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { LIMITS, uploadPhase } from '../../../shared/rules'
import type { GuestUploadStatus } from '../../../shared/types'
import { useHash } from '../../app/router'
import { LanguageSwitch, useI18n } from '../../i18n'
import type { MessageKey } from '../../i18n/en'
import { errorMessage } from '../../i18n/errors'
import { api, ApiError } from '../../lib/api'
import { normalizePhoto, PhotoError } from '../../lib/image'
import { acceptPrivacy, guestId, privacyAccepted } from '../../lib/local'
import { reportProblem } from '../../lib/sentry'
import { formatCountdown, formatTime } from '../../lib/time'
import { uploadPhoto, type UploadPhase } from '../../lib/upload'
import { useResource } from '../../lib/use-resource'
import { Donut } from '../../ui/Donut'
import { Icon, type IconName } from '../../ui/Icon'
import { ThemeToggle } from '../../ui/theme'
import './join.css'

type Current = Readonly<{
  phase: 'processing' | UploadPhase | 'done' | 'failed'
  progress: number
  preview?: string
  photoId?: string
  status?: GuestUploadStatus
  error?: string
  file?: File
}>

type ChipStatus = GuestUploadStatus | 'live'

// In-app browsers (Instagram, Facebook, TikTok, Android WebViews…) often
// break file pickers; guests are told to open the link in Safari or Chrome.
const EMBEDDED = /FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|TikTok|musical_ly|Bytedance|LinkedInApp|Pinterest|Twitter|; wv\)/i

const rise = (index: number) => ({ '--i': index }) as CSSProperties

/** Light display type with the last word emphasised, as in the design system titles. */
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

/** Clock time, with the weekday only when it is not today. Join data carries no timezone, so this is local time. */
function clockTime(iso: string, locale: string, now: number): string {
  const date = new Date(iso)
  const today = date.toDateString() === new Date(now).toDateString()
  return new Intl.DateTimeFormat(locale, today ? { hour: '2-digit', minute: '2-digit' } : { weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(date)
}

function Shell({ children, sheet }: Readonly<{ children: ReactNode; sheet?: ReactNode }>) {
  return (
    <div className="join">
      {/* While a sheet is open the page behind it is inert: no focus, no clicks, hidden from assistive tech. */}
      <div className="join-page" inert={!!sheet}>
        <header className="join-bar">
          <span className="brand">
            <span className="brand-mark" aria-hidden="true">
              E
            </span>
            <span>EPPIC</span>
          </span>
          <div className="join-tools">
            <LanguageSwitch />
            <ThemeToggle />
          </div>
        </header>
        <main className="join-main">{children}</main>
      </div>
      {sheet}
    </div>
  )
}

/** Brand gradient mesh; deliberately no event photos, so a join link reveals nothing that was shared. */
function Cover({ chip, eyebrow, title, line }: Readonly<{ chip?: ReactNode; eyebrow?: string; title: string; line?: string }>) {
  return (
    <section className="join-cover rise" style={rise(1)}>
      <div className="join-mesh" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      {chip}
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <h1 className="join-title">{emphasise(title)}</h1>
      {line ? <p className="join-cover-line">{line}</p> : null}
    </section>
  )
}

function StateCard({ icon, tone, title, children, index = 2 }: Readonly<{ icon: IconName; tone: 'coral' | 'violet' | 'cyan'; title: string; children?: ReactNode; index?: number }>) {
  return (
    <section className="card join-state rise" style={rise(index)}>
      <span className={`join-state-icon tile tile--${tone}`}>
        <Icon name={icon} size="lg" />
      </span>
      <h2>{emphasise(title)}</h2>
      {children}
    </section>
  )
}

function Sheet({ eyebrow, title, children }: Readonly<{ eyebrow: string; title: string; children: ReactNode }>) {
  const titleId = useId()
  const sheet = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = sheet.current
    if (!dialog) return
    heading.current?.focus({ preventScroll: true })

    const focusable = () => [...dialog.querySelectorAll<HTMLElement>(
      'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
    )].filter((element) => element.getAttribute('aria-hidden') !== 'true')
    const keepFocusInside = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // This consent and browser notice must be completed explicitly.
        event.preventDefault()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusable()
      if (items.length === 0) {
        event.preventDefault()
        heading.current?.focus()
        return
      }
      const first = items[0]!
      const last = items.at(-1)!
      if (event.shiftKey && (document.activeElement === first || document.activeElement === heading.current || !dialog.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault()
        first.focus()
      }
    }
    dialog.addEventListener('keydown', keepFocusInside)
    return () => {
      dialog.removeEventListener('keydown', keepFocusInside)
      if (previous?.isConnected && previous !== document.body && previous !== document.documentElement && !previous.closest('[inert]')) {
        previous.focus({ preventScroll: true })
        return
      }
      const target = document.querySelector<HTMLElement>('.join-main button:not(:disabled), .join-main a[href], .join-main input:not(:disabled)')
      if (target) target.focus({ preventScroll: true })
      else {
        const title = document.querySelector<HTMLElement>('.join-main h1')
        if (title) {
          title.tabIndex = -1
          title.focus({ preventScroll: true })
        }
      }
    }
  }, [title])
  return (
    <>
      <div className="join-scrim" aria-hidden="true" />
      <section ref={sheet} className="join-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <span className="join-grip" aria-hidden="true" />
        <div className="join-sheet-head">
          <p className="eyebrow">{eyebrow}</p>
          <LanguageSwitch />
        </div>
        <h2 id={titleId} ref={heading} tabIndex={-1}>
          {emphasise(title)}
        </h2>
        {children}
      </section>
    </>
  )
}

function Skeleton({ error }: Readonly<{ error?: string }>) {
  const { t } = useI18n()
  return (
    <>
      <div className="join-skel join-skel--cover" aria-hidden="true" />
      <div className="join-skel join-skel--tile" aria-hidden="true" />
      <div className="join-skel join-skel--button" aria-hidden="true" />
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : (
        <p className="visually-hidden" role="status">
          {t('join.opening')}
        </p>
      )}
    </>
  )
}

export default function JoinPage() {
  const token = useHash()
  return <GuestEvent key={token} token={token} />
}

function GuestEvent({ token }: Readonly<{ token: string }>) {
  const { t, locale } = useI18n()
  const guest = useMemo(() => (token ? guestId(token) : ''), [token])
  const [accepted, setAccepted] = useState(privacyAccepted)
  const [embeddedOk, setEmbeddedOk] = useState(() => !EMBEDDED.test(navigator.userAgent))
  const [copied, setCopied] = useState(false)
  const [current, setCurrent] = useState<Current | null>(null)
  const [now, setNow] = useState(Date.now)
  const previews = useRef(new Map<string, string>())
  const ownedPreviews = useRef(new Set<string>())
  const upload = useRef<AbortController | null>(null)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    const urls = ownedPreviews.current
    return () => {
      mounted.current = false
      upload.current?.abort()
      urls.forEach((url) => URL.revokeObjectURL(url))
      urls.clear()
    }
  }, [])

  const [pollMs, setPollMs] = useState(20_000)
  const state = useResource(
    () => (token ? api.join(token, guest) : Promise.reject(new ApiError(404, 'not_found', 'No token'))),
    [token, guest],
    pollMs,
  )

  // Poll faster while a photo waits for processing or approval.
  const waiting = state.data?.guest.uploads.some((upload) => upload.status === 'processing' || upload.status === 'pending')
  useEffect(() => setPollMs(waiting ? 5_000 : 20_000), [waiting])

  useEffect(() => {
    const uploads = state.data?.guest.uploads
    if (!uploads) return
    for (const item of uploads) {
      if (item.status !== 'rejected' && item.status !== 'failed') continue
      const url = previews.current.get(item.id)
      if (url) {
        URL.revokeObjectURL(url)
        ownedPreviews.current.delete(url)
        previews.current.delete(item.id)
      }
    }
    setCurrent((value) => {
      if (value?.phase !== 'done' || !value.photoId) return value
      const status = uploads.find((item) => item.id === value.photoId)?.status
      if (!status || status === value.status) return value
      return { ...value, status, preview: status === 'rejected' || status === 'failed' ? undefined : value.preview }
    })
  }, [state.data])

  // Countdowns follow the server clock so a phone with a wrong clock still agrees.
  const skew = useMemo(() => (state.data ? Date.parse(state.data.serverTime) - Date.now() : 0), [state.data])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [])

  if (!token || (state.error instanceof ApiError && state.error.code === 'not_found')) {
    return (
      <Shell>
        <Cover title={t('join.unavailableTitle')} line={t('join.unavailable')} />
      </Shell>
    )
  }
  if (!state.data) {
    return (
      <Shell>
        <Skeleton error={state.error ? errorMessage(t, state.error) : undefined} />
      </Shell>
    )
  }

  const { event, guest: usage } = state.data
  const title = event.publicTitle ?? t('join.defaultTitle')
  const serverNow = now + skew
  const phase = uploadPhase(event, serverNow)
  const busy = current?.phase === 'processing' || current?.phase === 'uploading' || current?.phase === 'finalizing'
  const cooldownMs = usage.nextAllowedAt ? Date.parse(usage.nextAllowedAt) - serverNow : 0
  const limitReached = usage.used >= event.photoLimit
  const awaitingSnapshot = current?.phase === 'done' && !!current.photoId && !usage.uploads.some((item) => item.id === current.photoId)
  const blocked = busy || state.loading || waiting || awaitingSnapshot || limitReached || cooldownMs > 0
  const coolingDown = !limitReached && cooldownMs > 0 && !busy
  const canPick = event.allowCamera || event.allowLibrary

  async function send(file: File) {
    if (upload.current || blocked || phase !== 'open') return
    const controller = new AbortController()
    upload.current = controller
    setCurrent({ phase: 'processing', progress: 0, file })
    let preview: string | undefined
    try {
      const photo = await normalizePhoto(file)
      controller.signal.throwIfAborted()
      preview = URL.createObjectURL(photo.thumb)
      ownedPreviews.current.add(preview)
      setCurrent({ phase: 'uploading', progress: 0, preview, file })
      const result = await uploadPhoto({ token, guestId: guest }, photo, (uploadPhase, progress) => {
        if (mounted.current && !controller.signal.aborted) setCurrent({ phase: uploadPhase, progress, preview, file })
      }, controller.signal)
      controller.signal.throwIfAborted()
      previews.current.set(result.photoId, preview)
      setCurrent({ phase: 'done', progress: 1, preview, photoId: result.photoId, status: result.status })
    } catch (error) {
      if (preview) {
        URL.revokeObjectURL(preview)
        ownedPreviews.current.delete(preview)
      }
      if (controller.signal.aborted || !mounted.current) return
      if (error instanceof PhotoError) reportProblem('photo_processing_failed', { reason: error.reason, type: file.type || 'unknown' })
      setCurrent({ phase: 'failed', progress: 0, error: errorMessage(t, error), file })
    } finally {
      upload.current = null
      if (mounted.current) state.reload()
    }
  }

  // The input stays in the accessibility tree (visually hidden, not `hidden`) so keyboard users can open the picker.
  const fileInput = (capture: boolean, label?: string) => (
    <input
      type="file"
      className="visually-hidden"
      accept="image/*,.heic,.heif"
      capture={capture ? 'environment' : undefined}
      disabled={blocked}
      aria-label={label}
      onChange={(change) => {
        const file = change.target.files?.[0]
        change.target.value = ''
        if (file) void send(file)
      }}
    />
  )
  const disabled = blocked ? ' is-disabled' : ''
  // The camera is the primary action; when hosts allow only the library, the library takes its place.
  const primaryCapture = event.allowCamera
  const primaryHint = coolingDown
    ? t('join.nextIn', { countdown: formatCountdown(cooldownMs) })
    : t(event.moderationMode === 'automatic' ? 'join.hintLive' : 'join.hintReview')

  const statusKey = (status: GuestUploadStatus): ChipStatus => (event.moderationMode === 'automatic' && status === 'accepted' ? 'live' : status)
  const statusText = (status: GuestUploadStatus) => t(`join.status.${statusKey(status)}` as MessageKey)

  const chip =
    phase === 'open' ? (
      <span className="chip chip--glass join-cover-chip">
        <span className="dot dot--pulse join-dot--live" aria-hidden="true" />
        {t('join.chipLive')}
      </span>
    ) : phase === 'before' ? (
      <span className="chip chip--glass join-cover-chip">
        <span className="dot join-dot--soon" aria-hidden="true" />
        {t('join.chipSoon')}
      </span>
    ) : (
      <span className="chip chip--glass join-cover-chip">
        <span className="dot join-dot--closed" aria-hidden="true" />
        {t('join.chipClosed')}
      </span>
    )
  const opening =
    phase === 'open'
      ? t('join.until', { time: clockTime(event.uploadsEndAt, locale, serverNow) })
      : phase === 'before'
        ? t('join.from', { time: clockTime(event.uploadsStartAt, locale, serverNow) })
        : ''
  const coverLine = [event.publicSubtitle, opening].filter(Boolean).join(' · ')

  const currentLabel = current
    ? current.phase === 'done'
      ? current.status === 'accepted'
        ? t('join.doneLive')
        : current.status === 'pending'
          ? t('join.donePending')
          : statusText(current.status ?? 'processing')
      : current.phase === 'failed'
        ? t('join.failed')
        : t(`join.phase.${current.phase}`)
    : ''

  let sheet: ReactNode = null
  if (!accepted) {
    const points: readonly (readonly [IconName, string, string])[] = [
      ['screen', 'coral', t('join.privacyDisplay')],
      ['download', 'violet', t('join.privacyDownload')],
      ['clock', 'cyan', t('join.privacyRetention', { days: LIMITS.retentionDays })],
      ['shield', 'green', t('join.privacyPermission')],
      ['user', 'amber', t('join.privacyAnonymous')],
    ]
    sheet = (
      <Sheet key="privacy" eyebrow={title} title={t('join.privacyTitle')}>
        <ul className="join-points">
          {points.map(([icon, tone, text]) => (
            <li key={icon}>
              <span className={`join-point-icon join-point-icon--${tone}`} aria-hidden="true">
                <Icon name={icon} size="sm" />
              </span>
              {text}
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="btn btn--primary btn--block sheen join-sheet-action"
          onClick={() => {
            acceptPrivacy()
            setAccepted(true)
          }}
        >
          {t('join.privacyAccept')}
        </button>
        <a className="join-sheet-link" href="/privacy" target="_blank" rel="noreferrer">
          {t('join.privacyMore')}
        </a>
      </Sheet>
    )
  } else if (!embeddedOk) {
    sheet = (
      <Sheet key="embedded" eyebrow={title} title={t('join.embeddedTitle')}>
        <ul className="join-points">
          <li>
            <span className="join-point-icon join-point-icon--amber" aria-hidden="true">
              <Icon name="external" size="sm" />
            </span>
            {t('join.embedded')}
          </li>
        </ul>
        <button
          type="button"
          className="btn btn--primary btn--block join-sheet-action"
          onClick={() => {
            navigator.clipboard?.writeText(window.location.href).then(() => setCopied(true), () => undefined)
          }}
        >
          <Icon name={copied ? 'check' : 'copy'} />
          {t(copied ? 'join.linkCopied' : 'join.copyLink')}
        </button>
        <span className="visually-hidden" role="status">
          {copied ? t('join.linkCopied') : ''}
        </span>
        <button type="button" className="btn btn--ghost btn--block" onClick={() => setEmbeddedOk(true)}>
          {t('join.embeddedContinue')}
        </button>
      </Sheet>
    )
  }

  return (
    <Shell sheet={sheet}>
      <Cover chip={chip} eyebrow={t('join.eyebrow')} title={title} line={coverLine} />
      {state.error ? (
        <p className="form-error" role="alert">
          {errorMessage(t, state.error)}
        </p>
      ) : null}

      {phase === 'before' ? (
        <StateCard icon="clock" tone="violet" title={t('join.opensIn')}>
          <p className="join-countdown gradient-text">{formatCountdown(Date.parse(event.uploadsStartAt) - serverNow)}</p>
          <p className="join-state-text">{t('join.opensAt', { time: formatTime(event.uploadsStartAt, locale) })}</p>
        </StateCard>
      ) : null}
      {phase === 'closed' ? (
        <StateCard icon="sparkle" tone="coral" title={t('join.closedTitle')}>
          <p className="join-state-text" role="status">
            {t('join.closed')}
          </p>
        </StateCard>
      ) : null}

      {phase === 'open' && limitReached ? (
        <StateCard icon="check" tone="cyan" title={t('join.limitTitle')}>
          <p className="join-state-text" role="status">
            {t('join.limitReached')}
          </p>
        </StateCard>
      ) : null}

      {phase === 'open' && !limitReached ? (
        <>
          {canPick ? (
            <label className={`tile tile--coral join-capture sheen rise${disabled}`} style={rise(2)}>
              <span className="orb">
                <Icon name={primaryCapture ? 'camera' : 'image'} size="lg" />
              </span>
              <span className="join-capture-text">
                <strong>{t(primaryCapture ? 'join.takePhoto' : 'join.choosePhoto')}</strong>
                <small>{primaryHint}</small>
              </span>
              <Icon name="arrow" />
              {fileInput(primaryCapture)}
            </label>
          ) : null}
          {event.allowCamera && event.allowLibrary ? (
            <label className={`join-library rise${disabled}`} style={rise(3)}>
              <Icon name="image" />
              {t('join.choosePhoto')}
              {fileInput(false)}
            </label>
          ) : null}
          <p className="join-tip rise" style={rise(3)}>
            <Icon name="sparkle" size="sm" />
            {t('join.landscapeTip')}
          </p>
          {waiting || awaitingSnapshot ? (
            <p className="notice join-notice" role="status">
              <Icon name="clock" size="sm" />
              {t('join.waitingApproval')}
            </p>
          ) : null}
        </>
      ) : null}

      {current ? (
        <section className={`card join-current rise${current.phase === 'failed' ? ' is-failed' : ''}`} style={rise(4)}>
          <div className="join-thumb">
            {current.preview ? (
              <img src={current.preview} alt="" />
            ) : (
              <span className={`join-thumb-empty${current.phase === 'processing' ? ' is-loading' : ''}`}>
                <Icon name={current.phase === 'failed' ? 'warning' : 'image'} />
              </span>
            )}
            {current.phase === 'done' && (current.status === 'accepted' || current.status === 'pending') ? (
              <span className={`join-thumb-badge join-thumb-badge--${current.status}`} aria-hidden="true">
                <Icon name={current.status === 'accepted' ? 'check' : 'clock'} size="sm" />
              </span>
            ) : null}
          </div>
          <div className="join-current-body">
            <div role="status">
              <strong>{currentLabel}</strong>
              {current.error ? <p className="join-current-error">{current.error}</p> : null}
            </div>
            {current.phase === 'uploading' ? (
              <>
                <div
                  className="join-progress"
                  role="progressbar"
                  aria-label={currentLabel}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(current.progress * 100)}
                >
                  <span style={{ width: `${Math.max(4, Math.round(current.progress * 100))}%` }} />
                </div>
                <div className="join-current-meta" aria-hidden="true">
                  <span>{t('join.metadataRemoved')}</span>
                  <span>{Math.round(current.progress * 100)}%</span>
                </div>
              </>
            ) : null}
            {current.phase === 'processing' || current.phase === 'finalizing' ? (
              <div className="join-progress join-progress--indeterminate" role="progressbar" aria-label={currentLabel}>
                <span />
              </div>
            ) : null}
            {current.phase === 'failed' && current.file && !blocked && phase === 'open' ? (
              <button type="button" className="btn btn--ghost btn--sm join-retry" onClick={() => void send(current.file!)}>
                <Icon name="refresh" size="sm" />
                {t('join.retry')}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {phase === 'open' ? (
        <section className="tile tile--cyan join-usage rise" style={rise(5)}>
          <Donut value={(usage.used / Math.max(1, event.photoLimit)) * 100} size={96} label={t('join.usage', { used: usage.used, limit: event.photoLimit })}>
            <span className="num">
              {usage.used}
              <span className="join-usage-of">/{event.photoLimit}</span>
            </span>
            <small>{t('join.photosUnit')}</small>
          </Donut>
          <div>
            <h2>{t('join.usage', { used: usage.used, limit: event.photoLimit })}</h2>
            <p>{t(limitReached ? 'join.usageDone' : 'join.usageHint')}</p>
            {coolingDown ? (
              <span className="join-timer">
                <Icon name="clock" size="sm" />
                {t('join.nextIn', { countdown: formatCountdown(cooldownMs) })}
              </span>
            ) : null}
          </div>
        </section>
      ) : null}

      {usage.uploads.length > 0 ? (
        <section className="join-history" aria-labelledby="join-history-title">
          <div className="join-section-head">
            <h2 id="join-history-title">{t('join.yourPhotos')}</h2>
            <span>{t('join.linkedBrowser')}</span>
          </div>
          <ul className="join-shots">
            {usage.uploads.map((upload, index) => {
              const preview = previews.current.get(upload.id)
              const key = statusKey(upload.status)
              return (
                <li key={upload.id} className="join-shot rise" style={rise(6 + Math.min(index, 6))}>
                  {preview ? (
                    <img src={preview} alt="" />
                  ) : (
                    <span className="join-shot-empty" aria-hidden="true">
                      <Icon name="image" />
                    </span>
                  )}
                  <span className="chip chip--glass join-shot-chip" aria-hidden="true">
                    <span className={`dot join-dot--${key}${key === 'processing' ? ' dot--pulse' : ''}`} />
                    <span className="join-shot-label">{t(`join.chip.${key}` as MessageKey)}</span>
                  </span>
                  <span className="visually-hidden">{statusText(upload.status)}</span>
                </li>
              )
            })}
            {phase === 'open' && !limitReached && canPick ? (
              <li className="join-shot rise" style={rise(6 + Math.min(usage.uploads.length, 6))}>
                <label className={`join-shot-add${disabled}`}>
                  <Icon name="plus" />
                  {fileInput(primaryCapture, t('join.addPhoto'))}
                </label>
              </li>
            ) : null}
          </ul>
        </section>
      ) : null}
    </Shell>
  )
}
