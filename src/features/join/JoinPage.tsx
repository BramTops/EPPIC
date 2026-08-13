import { useEffect, useRef, useState, type FormEvent } from 'react'

import { ApiError } from '../../lib/http'
import {
  finalizeReservedPhoto,
  reservePhotoUpload,
  resolveJoin,
  uploadReservedPhoto,
  type JoinEvent,
  type UploadReservation,
} from './api'
import {
  normalizePhoto,
  PhotoProcessingError,
  type NormalizedPhoto,
} from './normalize-photo'

type Phase =
  | 'accepted'
  | 'failed'
  | 'pending'
  | 'processing'
  | 'ready'
  | 'resolving'
  | 'unavailable'
  | 'uploading'

type PendingFinalize = Readonly<{
  photo: NormalizedPhoto
  reservation: UploadReservation
}>

function getJoinToken(): string {
  return window.location.hash.startsWith('#') ? window.location.hash.slice(1) : ''
}

function failureMessage(reason: unknown): string {
  if (reason instanceof PhotoProcessingError || reason instanceof ApiError) return reason.message
  return 'The photo upload failed. Check your connection and try again.'
}

function unavailableMessage(event: JoinEvent | null): string {
  if (event?.status === 'draft') return 'This event has not started yet.'
  if (event?.status === 'ended') return 'This event has ended and no longer accepts photos.'
  return 'This event link is unavailable. Ask the host for the current link.'
}

export function JoinPage() {
  const token = getJoinToken()
  const inputRef = useRef<HTMLInputElement>(null)
  const [event, setEvent] = useState<JoinEvent | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [pendingFinalize, setPendingFinalize] = useState<PendingFinalize | null>(null)
  const [phase, setPhase] = useState<Phase>('resolving')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) {
      setPhase('unavailable')
      return
    }

    let cancelled = false
    void resolveJoin(token)
      .then((resolvedEvent) => {
        if (cancelled) return
        setEvent(resolvedEvent)
        setPhase(resolvedEvent.status === 'live' ? 'ready' : 'unavailable')
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        setError(failureMessage(reason))
        setPhase('unavailable')
      })

    return () => {
      cancelled = true
    }
  }, [token])

  async function uploadPhoto(submitEvent: FormEvent<HTMLFormElement>) {
    submitEvent.preventDefault()
    if (!selectedFile || event?.status !== 'live') return

    setError(null)
    setPhase('processing')
    try {
      let attempt = pendingFinalize
      if (!attempt) {
        const photo = await normalizePhoto(selectedFile)
        setPhase('uploading')
        const reservation = await reservePhotoUpload(token)
        await uploadReservedPhoto(reservation, photo)
        attempt = { photo, reservation }
        setPendingFinalize(attempt)
      }

      setPhase('uploading')
      const status = await finalizeReservedPhoto(token, attempt.reservation, attempt.photo)
      setPendingFinalize(null)
      setPhase(status)
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === 'event_not_live') {
        setPendingFinalize(null)
        setEvent((current) => (current ? { ...current, status: 'ended' } : current))
        setPhase('unavailable')
      } else {
        setError(failureMessage(reason))
        setPhase('failed')
      }
    }
  }

  function chooseAnother() {
    setSelectedFile(null)
    setPendingFinalize(null)
    setError(null)
    setPhase('ready')
    if (inputRef.current) inputRef.current.value = ''
  }

  const busy = phase === 'processing' || phase === 'uploading'
  const completed = phase === 'accepted' || phase === 'pending'
  const title = event?.publicTitle ?? 'Private event'

  return (
    <main className="join-page">
      <section className="panel join-panel">
        <a className="brand join-brand" href="/" aria-label="EPPIC home">
          <span className="brand-mark" aria-hidden="true">
            E
          </span>
          <span>EPPIC</span>
        </a>
        <p className="eyebrow">Guest photo upload</p>
        <h1 className="page-title">{title}</h1>

        {phase === 'resolving' ? <p className="loading-copy">Opening event…</p> : null}

        {phase === 'unavailable' ? (
          <div className="join-state" role="status">
            <h2>Uploads unavailable</h2>
            <p>{unavailableMessage(event)}</p>
          </div>
        ) : null}

        {(phase === 'ready' || phase === 'failed' || busy) && event?.status === 'live' ? (
          <form className="stack-form join-form" onSubmit={uploadPhoto}>
            <p className="privacy-copy">
              Your original stays on this device. EPPIC uploads a resized WebP copy without source
              metadata. Approved photos are visible to the event host and slideshow.
            </p>
            <p className="beta-notice">
              Invite-only beta: uploads may fail on some browsers or connections. Do not upload
              sensitive photos. The owner manually cleans up event photos after testing.
            </p>
            <label htmlFor="guest-photo">Choose one photo</label>
            <input
              ref={inputRef}
              id="guest-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(changeEvent) => {
                setSelectedFile(changeEvent.target.files?.[0] ?? null)
                setPendingFinalize(null)
                setError(null)
                setPhase('ready')
              }}
            />
            <p className="field-help">JPEG, PNG, or WebP. 20 MB source maximum.</p>
            <button type="submit" disabled={!selectedFile || busy}>
              {phase === 'processing'
                ? 'Processing photo…'
                : phase === 'uploading'
                  ? 'Uploading photo…'
                  : phase === 'failed'
                    ? 'Try upload again'
                    : 'Upload photo'}
            </button>
          </form>
        ) : null}

        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}

        {completed ? (
          <div className="join-state join-success" role="status">
            <h2>{phase === 'accepted' ? 'Photo added' : 'Photo sent for approval'}</h2>
            <p>
              {phase === 'accepted'
                ? "The upload is now visible in the host's photo list."
                : 'The host will review your photo before it appears.'}
            </p>
            <button type="button" onClick={chooseAnother}>
              Add another photo
            </button>
          </div>
        ) : null}
      </section>
    </main>
  )
}
