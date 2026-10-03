import { useEffect, useRef, useState } from 'react'

import { hostUploadOpen } from '../../../shared/rules'
import type { HostPhoto } from '../../../shared/types'
import { Link } from '../../app/router'
import { useI18n } from '../../i18n'
import { errorMessage } from '../../i18n/errors'
import { api } from '../../lib/api'
import { normalizePhoto } from '../../lib/image'
import { formatDateTime } from '../../lib/time'
import { uploadPhoto } from '../../lib/upload'
import { useResource } from '../../lib/use-resource'
import { HostShell } from './HostShell'

type Tab = 'pending' | 'accepted' | 'all'
type PendingDelete = Readonly<{ ids: readonly string[]; timer?: number }>
type HostUpload = Readonly<{ key: string; name: string; state: string; error?: boolean }>

const UNDO_MS = 3_000

function Moderation({ id }: Readonly<{ id: string }>) {
  const { t, locale } = useI18n()
  const event = useResource(() => api.events.get(id), [id])
  const photos = useResource(() => api.photos.list(id), [id], 10_000)
  const [tab, setTab] = useState<Tab | null>(null)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploads, setUploads] = useState<readonly HostUpload[]>([])
  const [uploading, setUploading] = useState(false)
  const uploadBatch = useRef<AbortController | null>(null)
  // Deletion is deferred for three seconds behind an Undo toast: nothing is
  // deleted (and no show page changes) until the toast expires.
  const pendingDeletes = useRef(new Map<number, PendingDelete>())
  const [, setDeleteVersion] = useState(0)
  const rerender = () => setDeleteVersion((version) => version + 1)

  useEffect(() => {
    // Leaving the page commits deletions that are still waiting on their toast.
    const flush = () => {
      for (const pending of pendingDeletes.current.values()) {
        if (pending.timer === undefined) continue
        window.clearTimeout(pending.timer)
        void api.photos.moderate(id, pending.ids, 'delete', true).catch(() => undefined)
      }
      pendingDeletes.current.clear()
    }
    window.addEventListener('pagehide', flush)
    return () => {
      uploadBatch.current?.abort()
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [id])

  const hidden = new Set([...pendingDeletes.current.values()].flatMap((pending) => pending.ids))
  const all = (photos.data ?? []).filter((photo) => !hidden.has(photo.id))
  const counts = { pending: all.filter((photo) => photo.status === 'pending').length, accepted: 0, all: all.length }
  counts.accepted = counts.all - counts.pending
  // Manual-moderation events open on the pending queue, others on everything.
  const activeTab: Tab = tab ?? (event.data?.moderationMode === 'manual' ? 'pending' : 'all')
  const visible = activeTab === 'all' ? all : all.filter((photo) => photo.status === activeTab)
  const selectedVisible = visible.filter((photo) => selected.has(photo.id))

  function toggle(photoId: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (!next.delete(photoId)) next.add(photoId)
      return next
    })
  }

  async function decide(ids: readonly string[], action: 'accept' | 'reject') {
    if (!window.confirm(t(action === 'accept' ? 'moderation.confirmAccept' : 'moderation.confirmReject', { count: ids.length }))) return
    setBusy(true)
    setError(null)
    try {
      await api.photos.moderate(id, ids, action)
      setSelected(new Set())
    } catch (reason) {
      setError(errorMessage(t, reason))
    } finally {
      // Earlier batches may already have succeeded when a later batch fails.
      photos.reload()
      setBusy(false)
    }
  }

  function remove(ids: readonly string[]) {
    const key = Date.now() + Math.random()
    const timer = window.setTimeout(() => {
      pendingDeletes.current.set(key, { ids })
      rerender()
      api.photos
        .moderate(id, ids, 'delete')
        .catch((reason: unknown) => setError(errorMessage(t, reason)))
        .finally(() => {
          pendingDeletes.current.delete(key)
          rerender()
          photos.reload()
        })
    }, UNDO_MS)
    pendingDeletes.current.set(key, { ids, timer })
    setSelected(new Set())
    rerender()
  }

  function undo(key: number) {
    const pending = pendingDeletes.current.get(key)
    if (!pending || pending.timer === undefined) return
    window.clearTimeout(pending.timer)
    pendingDeletes.current.delete(key)
    rerender()
  }

  async function regroup(photo: HostPhoto, action: 'promote' | 'separate') {
    setBusy(true)
    try {
      await api.photos.regroup(id, photo.id, action)
      photos.reload()
    } catch (reason) {
      setError(errorMessage(t, reason))
    } finally {
      setBusy(false)
    }
  }

  async function addPhotos(files: readonly File[]) {
    if (uploadBatch.current || !files.length) return
    const controller = new AbortController()
    uploadBatch.current = controller
    setUploading(true)
    const update = (key: string, patch: Partial<HostUpload>) =>
      setUploads((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)))
    const items = files.map((file, index) => ({ key: `${Date.now()}-${index}`, name: file.name, state: t('upload.waiting') }))
    setUploads((current) => [...items, ...current].slice(0, 20))

    // One at a time keeps memory bounded on phones: each photo is decoded at full size.
    try {
      for (const [index, file] of files.entries()) {
        if (controller.signal.aborted) break
        const key = items[index]!.key
        try {
          update(key, { state: t('upload.processing') })
          const photo = await normalizePhoto(file)
          controller.signal.throwIfAborted()
          await uploadPhoto({ eventId: id }, photo, (phase, fraction) => {
            if (!controller.signal.aborted) update(key, { state: phase === 'uploading' ? t('upload.uploading', { percent: Math.round(fraction * 100) }) : t('upload.finishing') })
          }, controller.signal)
          update(key, { state: t('upload.done') })
        } catch (reason) {
          if (controller.signal.aborted) break
          update(key, { state: errorMessage(t, reason), error: true })
        }
      }
    } finally {
      uploadBatch.current = null
      if (!controller.signal.aborted) {
        setUploading(false)
        photos.reload()
      }
    }
  }

  const canUpload = event.data ? hostUploadOpen(event.data) : false

  return (
    <main className="host-main">
      <Link className="back-link" href={`/host/events/${id}`}>
        {t('moderation.back')}
      </Link>
      <div className="page-heading-row photo-heading-row">
        <div>
          <p className="eyebrow">{t('moderation.eyebrow')}</p>
          <h1 className="page-title">{event.data?.internalName ?? t('moderation.title')}</h1>
        </div>
        <div className="button-row">
          <label className={`button-link${canUpload && !uploading ? '' : ' is-disabled'}`}>
            {t('moderation.addPhotos')}
            <input
              type="file"
              accept="image/*,.heic,.heif"
              multiple
              hidden
              disabled={!canUpload || uploading}
              onChange={(change) => {
                void addPhotos([...(change.target.files ?? [])])
                change.target.value = ''
              }}
            />
          </label>
          <button type="button" className="secondary-button" disabled={photos.loading} onClick={photos.reload}>
            {photos.loading ? t('common.refreshing') : t('common.refresh')}
          </button>
        </div>
      </div>
      {!canUpload && event.data ? <p className="field-help">{t('moderation.uploadWindow')}</p> : null}

      {uploads.length > 0 ? (
        <ul className="upload-list">
          {uploads.map((item) => (
            <li key={item.key} className={item.error ? 'is-error' : undefined}>
              <span>{item.name}</span>
              <span>{item.state}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="tabs" role="tablist">
        {(['pending', 'accepted', 'all'] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            className={activeTab === key ? 'tab is-active' : 'tab'}
            onClick={() => setTab(key)}
          >
            {t(`moderation.tab.${key}`)} ({counts[key]})
          </button>
        ))}
      </div>

      {error || event.error || photos.error ? (
        <p className="form-error" role="alert">
          {error ?? errorMessage(t, event.error ?? photos.error)}
        </p>
      ) : null}

      {selectedVisible.length > 0 ? (
        <div className="bulk-bar" role="toolbar" aria-label={t('moderation.bulk')}>
          <span>{t('moderation.selected', { count: selectedVisible.length })}</span>
          {selectedVisible.some((photo) => photo.status === 'pending') ? (
            <>
              <button type="button" disabled={busy} onClick={() => void decide(selectedVisible.filter((photo) => photo.status === 'pending').map((photo) => photo.id), 'accept')}>
                {t('moderation.accept')}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => void decide(selectedVisible.filter((photo) => photo.status === 'pending').map((photo) => photo.id), 'reject')}
              >
                {t('moderation.reject')}
              </button>
            </>
          ) : null}
          <button type="button" className="danger-button" disabled={busy} onClick={() => remove(selectedVisible.map((photo) => photo.id))}>
            {t('moderation.delete')}
          </button>
          <button type="button" className="text-button" onClick={() => setSelected(new Set())}>
            {t('common.cancel')}
          </button>
        </div>
      ) : null}

      {!photos.data && !photos.error ? <p className="loading-copy">{t('common.loading')}</p> : null}
      {photos.data && visible.length === 0 ? (
        <section className="panel empty-state">
          <h2>{t(activeTab === 'pending' ? 'moderation.emptyPending' : 'moderation.empty')}</h2>
          <p>{t('moderation.emptyLede')}</p>
        </section>
      ) : null}

      <section className="photo-grid" aria-label={t('moderation.title')}>
        {visible.map((photo) => (
          <article className={`panel photo-card${selected.has(photo.id) ? ' is-selected' : ''}`} key={photo.id}>
            <label className="photo-select">
              <input type="checkbox" checked={selected.has(photo.id)} onChange={() => toggle(photo.id)} />
              <span className="visually-hidden">{t('moderation.select')}</span>
            </label>
            <a href={photo.fullUrl} target="_blank" rel="noreferrer">
              <img
                className="photo-preview"
                src={photo.thumbUrl}
                alt={t('moderation.photoAlt', { time: formatDateTime(photo.createdAt, locale) })}
                loading="lazy"
              />
            </a>
            <div className="photo-card-topline">
              <span className="badge-row">
                <span className={`status-badge status-badge--${photo.status}`}>{t(`status.${photo.status}`)}</span>
                {photo.hostUpload ? <span className="status-badge status-badge--role">{t('moderation.hostUpload')}</span> : null}
                {!photo.groupId && photo.groupSize > 1 ? (
                  <span className="status-badge status-badge--group">{t('moderation.similar', { count: photo.groupSize - 1 })}</span>
                ) : null}
                {photo.groupId ? <span className="status-badge status-badge--group">{t('moderation.suppressed')}</span> : null}
              </span>
              <time dateTime={photo.createdAt}>{formatDateTime(photo.createdAt, locale)}</time>
            </div>
            <div className="photo-actions">
              {photo.status === 'pending' ? (
                <>
                  <button type="button" disabled={busy} onClick={() => void decide([photo.id], 'accept')}>
                    {t('moderation.accept')}
                  </button>
                  <button type="button" className="secondary-button" disabled={busy} onClick={() => void decide([photo.id], 'reject')}>
                    {t('moderation.reject')}
                  </button>
                </>
              ) : null}
              <button type="button" className="danger-button" disabled={busy} onClick={() => remove([photo.id])}>
                {t('moderation.delete')}
              </button>
              {photo.groupId ? (
                <>
                  <button type="button" className="text-button" disabled={busy} onClick={() => void regroup(photo, 'promote')}>
                    {t('moderation.promote')}
                  </button>
                  <button type="button" className="text-button" disabled={busy} onClick={() => void regroup(photo, 'separate')}>
                    {t('moderation.separate')}
                  </button>
                </>
              ) : null}
            </div>
          </article>
        ))}
      </section>

      <div className="toast-stack" aria-live="polite">
        {[...pendingDeletes.current.entries()].filter(([, pending]) => pending.timer !== undefined).map(([key, pending]) => (
          <div className="toast" key={key}>
            <span>{t('moderation.deleted', { count: pending.ids.length })}</span>
            <button type="button" className="text-button" onClick={() => undo(key)}>
              {t('moderation.undo')}
            </button>
          </div>
        ))}
      </div>
    </main>
  )
}

export default function PhotosPage({ id }: Readonly<{ id?: string }>) {
  return <HostShell>{id ? <Moderation key={id} id={id} /> : null}</HostShell>
}
