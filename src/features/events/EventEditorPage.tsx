import { useEffect, useState, type FormEvent } from 'react'

import { ApiError } from '../../lib/http'
import { useAuth } from '../auth/AuthProvider'
import {
  createEvent,
  getEvent,
  transitionEvent,
  updateEvent,
  type EventDetail,
  type ModerationMode,
} from './api'
import { HostShell } from './HostShell'

type EditorProps = Readonly<{
  eventId?: string
}>

function errorMessage(reason: unknown): string {
  return reason instanceof ApiError ? reason.message : 'The event request failed. Try again.'
}

export function EventEditorPage({ eventId }: EditorProps) {
  const { session } = useAuth()
  const accessToken = session?.access_token
  const [event, setEvent] = useState<EventDetail | null>(null)
  const [internalName, setInternalName] = useState('')
  const [publicTitle, setPublicTitle] = useState('')
  const [moderationMode, setModerationMode] = useState<ModerationMode>('automatic')
  const [loading, setLoading] = useState(Boolean(eventId))
  const [busyAction, setBusyAction] = useState<'end' | 'save' | 'start' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!accessToken || !eventId) return
    let cancelled = false

    void getEvent(accessToken, eventId)
      .then((loadedEvent) => {
        if (cancelled) return
        setEvent(loadedEvent)
        setInternalName(loadedEvent.internalName)
        setPublicTitle(loadedEvent.publicTitle ?? '')
        setModerationMode(loadedEvent.moderationMode)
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
  }, [accessToken, eventId])

  async function save(eventSubmit: FormEvent<HTMLFormElement>) {
    eventSubmit.preventDefault()
    if (!accessToken) return
    setBusyAction('save')
    setError(null)
    setNotice(null)

    try {
      const fields = {
        internalName,
        moderationMode,
        publicTitle: publicTitle.trim() || null,
      }

      if (!eventId) {
        const created = await createEvent(accessToken, fields)
        window.location.assign(`/host/events/${created.id}`)
        return
      }

      const updated = await updateEvent(accessToken, eventId, fields)
      setEvent(updated)
      setInternalName(updated.internalName)
      setPublicTitle(updated.publicTitle ?? '')
      setNotice('Event details saved.')
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusyAction(null)
    }
  }

  async function changeStatus(action: 'end' | 'start') {
    if (!accessToken || !eventId) return
    if (
      action === 'end' &&
      !window.confirm('End this event? Guests cannot upload and the event cannot be reopened.')
    ) {
      return
    }

    setBusyAction(action)
    setError(null)
    setNotice(null)
    try {
      const updated = await transitionEvent(accessToken, eventId, action)
      setEvent(updated)
      setNotice(action === 'start' ? 'Event is live.' : 'Event ended.')
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusyAction(null)
    }
  }

  async function copyLink(label: 'join' | 'show', value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setNotice(`${label === 'join' ? 'Join' : 'Show'} link copied.`)
      setError(null)
    } catch {
      setError('Copy failed. Select the link and copy it manually.')
    }
  }

  const ended = event?.status === 'ended'

  return (
    <HostShell>
      <main className="host-main editor-layout">
        <section>
          <a className="back-link" href="/host/events">
            Back to events
          </a>
          <p className="eyebrow">{eventId ? 'Manage event' : 'New event'}</p>
          <div className="editor-title-row">
            <h1 className="page-title">{eventId ? event?.internalName ?? 'Event' : 'Create event'}</h1>
            {event ? (
              <span className={`status-badge status-badge--${event.status}`}>{event.status}</span>
            ) : null}
          </div>

          {loading ? <p className="loading-copy">Loading event…</p> : null}

          {!loading && (!eventId || event) ? (
            <form onSubmit={save} className="panel stack-form event-form">
              <label htmlFor="internal-name">Internal name</label>
              <input
                id="internal-name"
                maxLength={40}
                required
                disabled={ended}
                value={internalName}
                onChange={(inputEvent) => setInternalName(inputEvent.target.value)}
              />
              <p className="field-help">Visible only to you. 40 characters maximum.</p>

              <label htmlFor="public-title">Public slideshow title</label>
              <input
                id="public-title"
                maxLength={40}
                disabled={ended}
                value={publicTitle}
                onChange={(inputEvent) => setPublicTitle(inputEvent.target.value)}
              />
              <p className="field-help">Optional. Guests and slideshow viewers may see this.</p>

              <fieldset disabled={ended}>
                <legend>Moderation</legend>
                <label className="radio-row">
                  <input
                    type="radio"
                    name="moderation"
                    checked={moderationMode === 'automatic'}
                    onChange={() => setModerationMode('automatic')}
                  />
                  <span>
                    <strong>Automatic</strong>
                    <small>Uploads appear after processing.</small>
                  </span>
                </label>
                <label className="radio-row">
                  <input
                    type="radio"
                    name="moderation"
                    checked={moderationMode === 'manual'}
                    onChange={() => setModerationMode('manual')}
                  />
                  <span>
                    <strong>Manual</strong>
                    <small>You approve each upload first.</small>
                  </span>
                </label>
              </fieldset>

              {!ended ? (
                <button type="submit" disabled={busyAction !== null}>
                  {busyAction === 'save' ? 'Saving…' : eventId ? 'Save details' : 'Create event'}
                </button>
              ) : null}
            </form>
          ) : null}

          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p className="notice" role="status">
              {notice}
            </p>
          ) : null}
        </section>

        {event ? (
          <aside className="editor-sidebar">
            <section className="panel lifecycle-panel">
              <p className="status-label">Lifecycle</p>
              {event.status === 'draft' ? (
                <>
                  <p>Draft events cannot accept guest uploads.</p>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void changeStatus('start')}
                  >
                    {busyAction === 'start' ? 'Starting…' : 'Start event'}
                  </button>
                </>
              ) : null}
              {event.status === 'live' ? (
                <>
                  <p>The event is live. Ending it cannot be undone.</p>
                  <button
                    type="button"
                    className="danger-button"
                    disabled={busyAction !== null}
                    onClick={() => void changeStatus('end')}
                  >
                    {busyAction === 'end' ? 'Ending…' : 'End event'}
                  </button>
                </>
              ) : null}
              {event.status === 'ended' ? (
                <p>This event is closed and cannot be reopened in the lean beta.</p>
              ) : null}
            </section>

            <section className="panel share-panel">
              <p className="status-label">Private links</p>
              <label htmlFor="join-link">Guest join link</label>
              <div className="copy-row">
                <input id="join-link" readOnly value={event.joinUrl} />
                <button type="button" onClick={() => void copyLink('join', event.joinUrl)}>
                  Copy
                </button>
              </div>
              <label htmlFor="show-link">Slideshow link</label>
              <div className="copy-row">
                <input id="show-link" readOnly value={event.showUrl} />
                <button type="button" onClick={() => void copyLink('show', event.showUrl)}>
                  Copy
                </button>
              </div>
              <p className="field-help">Keep these links private. They grant different access.</p>
            </section>

            <section className="panel cleanup-panel">
              <p className="status-label">Photos and cleanup</p>
              <p>Review, approve, reject, or delete finalized guest uploads.</p>
              {event.status === 'ended' ? (
                <p className="field-help">
                  Uploads are closed. Before cleanup, wait for in-flight uploads and issued upload
                  links to expire, then remove Storage objects before database rows.
                </p>
              ) : (
                <p className="field-help">
                  After ending this event, the owner manually cleans up its Storage objects and
                  records.
                </p>
              )}
              <a href={`/host/events/${event.id}/photos`}>View uploaded photos</a>
            </section>
          </aside>
        ) : null}
      </main>
    </HostShell>
  )
}
