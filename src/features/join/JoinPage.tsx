import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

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

type Current = Readonly<{
  phase: 'processing' | UploadPhase | 'done' | 'failed'
  progress: number
  preview?: string
  photoId?: string
  status?: GuestUploadStatus
  error?: string
  file?: File
}>

// In-app browsers (Instagram, Facebook, TikTok, Android WebViews…) often
// break file pickers; guests are told to open the link in Safari or Chrome.
const EMBEDDED = /FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|TikTok|musical_ly|Bytedance|LinkedInApp|Pinterest|Twitter|; wv\)/i

function Panel({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <main className="join-page">
      <section className="panel join-panel">
        <div className="join-top">
          <span className="brand join-brand">
            <span className="brand-mark" aria-hidden="true">
              E
            </span>
            <span>EPPIC</span>
          </span>
          <LanguageSwitch />
        </div>
        {children}
      </section>
    </main>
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
      <Panel>
        <h1 className="page-title">{t('join.unavailableTitle')}</h1>
        <p className="lede compact">{t('join.unavailable')}</p>
      </Panel>
    )
  }
  if (!state.data) {
    return (
      <Panel>
        <p className="loading-copy">{state.error ? errorMessage(t, state.error) : t('join.opening')}</p>
      </Panel>
    )
  }

  const { event, guest: usage } = state.data
  const title = event.publicTitle ?? t('join.defaultTitle')

  if (!accepted) {
    return (
      <Panel>
        <p className="eyebrow">{title}</p>
        <h1 className="page-title">{t('join.privacyTitle')}</h1>
        <ul className="privacy-list">
          <li>{t('join.privacyDisplay')}</li>
          <li>{t('join.privacyDownload')}</li>
          <li>{t('join.privacyRetention', { days: LIMITS.retentionDays })}</li>
          <li>{t('join.privacyPermission')}</li>
          <li>{t('join.privacyAnonymous')}</li>
        </ul>
        <button
          type="button"
          onClick={() => {
            acceptPrivacy()
            setAccepted(true)
          }}
        >
          {t('join.privacyAccept')}
        </button>
        <a className="back-link" href="/privacy" target="_blank" rel="noreferrer">
          {t('join.privacyMore')}
        </a>
      </Panel>
    )
  }

  if (!embeddedOk) {
    return (
      <Panel>
        <h1 className="page-title">{t('join.embeddedTitle')}</h1>
        <p className="lede compact">{t('join.embedded')}</p>
        <button type="button" className="secondary-button" onClick={() => setEmbeddedOk(true)}>
          {t('join.embeddedContinue')}
        </button>
      </Panel>
    )
  }

  const serverNow = now + skew
  const phase = uploadPhase(event, serverNow)
  const busy = current?.phase === 'processing' || current?.phase === 'uploading' || current?.phase === 'finalizing'
  const cooldownMs = usage.nextAllowedAt ? Date.parse(usage.nextAllowedAt) - serverNow : 0
  const limitReached = usage.used >= event.photoLimit
  const awaitingSnapshot = current?.phase === 'done' && !!current.photoId && !usage.uploads.some((item) => item.id === current.photoId)
  const blocked = busy || state.loading || waiting || awaitingSnapshot || limitReached || cooldownMs > 0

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

  const picker = (capture: boolean) => (
    <label className={`button-link join-picker${blocked ? ' is-disabled' : ''}${capture ? '' : ' secondary-button'}`}>
      {t(capture ? 'join.takePhoto' : 'join.choosePhoto')}
      <input
        type="file"
        accept="image/*,.heic,.heif"
        capture={capture ? 'environment' : undefined}
        hidden
        disabled={blocked}
        onChange={(change) => {
          const file = change.target.files?.[0]
          change.target.value = ''
          if (file) void send(file)
        }}
      />
    </label>
  )

  const statusText = (status: GuestUploadStatus) =>
    t(`join.status.${event.moderationMode === 'automatic' && status === 'accepted' ? 'live' : status}` as MessageKey)

  return (
    <Panel>
      <p className="eyebrow">{t('join.eyebrow')}</p>
      <h1 className="page-title">{title}</h1>
      {event.publicSubtitle ? <p className="lede compact">{event.publicSubtitle}</p> : null}
      {state.error ? <p className="form-error" role="alert">{errorMessage(t, state.error)}</p> : null}

      {phase === 'before' ? (
        <div className="join-state" role="status">
          <h2>{t('join.opensIn', { countdown: formatCountdown(Date.parse(event.uploadsStartAt) - serverNow) })}</h2>
          <p>{t('join.opensAt', { time: formatTime(event.uploadsStartAt, locale) })}</p>
        </div>
      ) : null}
      {phase === 'closed' ? (
        <div className="join-state" role="status">
          <h2>{t('join.closedTitle')}</h2>
          <p>{t('join.closed')}</p>
        </div>
      ) : null}

      {phase === 'open' ? (
        <div className="join-form">
          <div className="join-pickers">
            {event.allowCamera ? picker(true) : null}
            {event.allowLibrary ? picker(false) : null}
          </div>
          <p className="field-help">{t('join.landscapeTip')}</p>
          <p className="join-usage">
            {t('join.usage', { used: usage.used, limit: event.photoLimit })}
            {!limitReached && cooldownMs > 0 && !busy ? ` · ${t('join.nextIn', { countdown: formatCountdown(cooldownMs) })}` : ''}
          </p>
          {limitReached ? <p className="notice">{t('join.limitReached')}</p> : null}
          {waiting || awaitingSnapshot ? <p className="notice" role="status">{t('join.waitingApproval')}</p> : null}
        </div>
      ) : null}

      {current ? (
        <div className={`join-current${current.phase === 'failed' ? ' is-failed' : ''}`} role="status">
          {current.preview ? <img src={current.preview} alt="" /> : <span className="join-current-placeholder" />}
          <div>
            <strong>
              {current.phase === 'done'
                ? current.status === 'accepted'
                  ? t('join.doneLive')
                  : current.status === 'pending'
                    ? t('join.donePending')
                    : statusText(current.status ?? 'processing')
                : current.phase === 'failed'
                  ? t('join.failed')
                  : t(`join.phase.${current.phase}`)}
            </strong>
            {current.phase === 'uploading' ? (
              <progress max={1} value={current.progress}>
                {Math.round(current.progress * 100)}%
              </progress>
            ) : null}
            {current.phase === 'processing' || current.phase === 'finalizing' ? <progress /> : null}
            {current.error ? <p className="form-error">{current.error}</p> : null}
            {current.phase === 'failed' && current.file && !blocked && phase === 'open' ? (
              <button type="button" className="text-button" onClick={() => void send(current.file!)}>
                {t('join.retry')}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {usage.uploads.length > 0 ? (
        <section className="join-history">
          <h2>{t('join.yourPhotos')}</h2>
          <ul>
            {usage.uploads.map((upload) => (
              <li key={upload.id}>
                {previews.current.get(upload.id) ? <img src={previews.current.get(upload.id)} alt="" /> : <span className="join-current-placeholder" />}
                <span className={`status-badge status-badge--${upload.status}`}>{statusText(upload.status)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </Panel>
  )
}
