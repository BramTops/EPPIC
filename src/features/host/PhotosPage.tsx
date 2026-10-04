import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { hostUploadOpen } from '../../../shared/rules'
import type { HostPhoto } from '../../../shared/types'
import { Link } from '../../app/router'
import { useI18n } from '../../i18n'
import { errorMessage } from '../../i18n/errors'
import { api } from '../../lib/api'
import { normalizePhoto } from '../../lib/image'
import { uploadPhoto } from '../../lib/upload'
import { useResource } from '../../lib/use-resource'
import { Icon } from '../../ui/Icon'
import { useAuth } from '../auth/AuthProvider'
import { HostAppBar, HostShell } from './HostShell'
import { PhotoLightbox } from './PhotoLightbox'
import { PhotoTile } from './PhotoTile'
import './photos.css'

type Tab = 'pending' | 'accepted' | 'all'
type PendingDelete = Readonly<{ ids: readonly string[]; timer?: number }>
type HostUpload = Readonly<{ key: string; name: string; state: string; error?: boolean }>
type Lightbox = Readonly<{ id: string; index: number }>

const UNDO_MS = 3_000
const SKELETON_TILES = 10

/** File input that stays keyboard-reachable; the label around it is the visible control. */
function UploadPicker({
  className,
  label,
  disabled,
  onFiles,
  children,
}: Readonly<{ className: string; label: string; disabled: boolean; onFiles: (files: File[]) => void; children: ReactNode }>) {
  return (
    <label className={`${className}${disabled ? ' is-disabled' : ''}`}>
      {children}
      <input
        type="file"
        className="visually-hidden"
        accept="image/*,.heic,.heif"
        multiple
        aria-label={label}
        disabled={disabled}
        onChange={(change) => {
          onFiles([...(change.target.files ?? [])])
          change.target.value = ''
        }}
      />
    </label>
  )
}

function Moderation({ id }: Readonly<{ id: string }>) {
  const { t } = useI18n()
  const { session } = useAuth()
  // The shell gates on the session; the data hooks wait for it too, because the
  // shell's upload button lives in its tab bar and needs the event's upload state.
  const event = useResource(() => (session ? api.events.get(id) : Promise.resolve(undefined)), [id, session?.user.id])
  const photos = useResource(() => (session ? api.photos.list(id) : Promise.resolve([])), [id, session?.user.id], 10_000)
  const [tab, setTab] = useState<Tab | null>(null)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploads, setUploads] = useState<readonly HostUpload[]>([])
  const [uploading, setUploading] = useState(false)
  const [light, setLight] = useState<Lightbox | null>(null)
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
  const selectedPending = selectedVisible.filter((photo) => photo.status === 'pending')
  const visibleById = new Map(visible.map((photo) => [photo.id, photo]))
  const grouped: HostPhoto[][] = []
  const groupedIds = new Set<string>()
  for (const photo of visible) {
    if (groupedIds.has(photo.id)) continue
    const parent = photo.groupId ? visibleById.get(photo.groupId) : undefined
    if (!photo.groupId && photo.groupSize > 1) {
      const members = visible.filter((candidate) => candidate.groupId === photo.id)
      const group = [photo, ...members]
      grouped.push(group)
      group.forEach((member) => groupedIds.add(member.id))
    } else if (parent && parent.groupSize > 1) {
      // Render suppressed copies next to their accepted root when both pass the
      // active status filter. Otherwise keep them visible as their own tile.
      continue
    } else {
      grouped.push([photo])
      groupedIds.add(photo.id)
    }
  }
  const flat = grouped.flat()
  const flatIndex = new Map(flat.map((photo, position) => [photo.id, position]))

  // After the open photo leaves the list (approved, rejected) the viewer moves on
  // to whatever took its place; it closes when nothing is left.
  const foundAt = light ? (flatIndex.get(light.id) ?? -1) : -1
  const lightIndex = light ? (foundAt >= 0 ? foundAt : Math.min(light.index, flat.length - 1)) : -1
  const lightPhoto = flat[lightIndex]
  if (light && !lightPhoto) setLight(null)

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
  const pickDisabled = !canUpload || uploading
  const lead = event.data?.publicTitle && event.data.publicTitle !== event.data.internalName ? event.data.publicTitle : null
  const name = event.data?.internalName ?? t('moderation.title')
  const barTitle = event.data ? (lead ? `${lead} · ${name}` : name) : name
  const showBulk = selectedVisible.length > 0
  const failure = error ?? (event.error || photos.error ? errorMessage(t, event.error ?? photos.error) : null)
  const deleteToasts = [...pendingDeletes.current.entries()].filter(([, pending]) => pending.timer !== undefined)

  const fab = canUpload ? (
    <UploadPicker className="host-fab" label={t('moderation.addPhotos')} disabled={uploading} onFiles={(files) => void addPhotos(files)}>
      <Icon name="camera" />
    </UploadPicker>
  ) : undefined

  return (
    <HostShell fab={fab}>
      <HostAppBar>
        <Link className="icon-btn" href={`/host/events/${id}`} aria-label={t('moderation.back')}>
          <Icon name="back" />
        </Link>
        <div className="ph-bar-title">
          <small>{t('moderation.eyebrow')}</small>
          <h1>{barTitle}</h1>
        </div>
        <UploadPicker className="icon-btn" label={t('moderation.addPhotos')} disabled={pickDisabled} onFiles={(files) => void addPhotos(files)}>
          <Icon name="plus" />
        </UploadPicker>
      </HostAppBar>

      <main className={`host-main ph-page${showBulk ? ' has-bulk' : ''}`}>
        <div className="ph-head rise">
          <div className="ph-head-text">
            <Link className="back-link" href={`/host/events/${id}`}>
              <Icon name="back" size="sm" />
              {t('moderation.back')}
            </Link>
            <h1 className="page-title">
              {lead ? <span>{lead} · </span> : null}
              <strong>{name}</strong>
            </h1>
          </div>
          <div className="ph-head-actions">
            <button type="button" className="btn btn--ghost" disabled={photos.loading} onClick={photos.reload}>
              <Icon name="refresh" size="sm" />
              {photos.loading ? t('common.refreshing') : t('common.refresh')}
            </button>
            <UploadPicker className="btn btn--primary" label={t('moderation.addPhotos')} disabled={pickDisabled} onFiles={(files) => void addPhotos(files)}>
              <Icon name="plus" size="sm" />
              {t('moderation.addPhotos')}
            </UploadPicker>
          </div>
        </div>

        {!canUpload && event.data ? (
          <p className="ph-note rise" style={{ '--i': 1 } as CSSProperties}>
            <Icon name="clock" size="sm" />
            {t('moderation.uploadWindow')}
          </p>
        ) : null}

        {uploads.length > 0 ? (
          <ul className="ph-uploads" aria-label={t('moderation.uploads')}>
            {uploads.map((item) => {
              const done = !item.error && item.state === t('upload.done')
              return (
                <li key={item.key} className={`ph-up${item.error ? ' is-error' : done ? ' is-done' : ''}`}>
                  <span className="ph-up-icon" aria-hidden="true">
                    {item.error ? <Icon name="warning" size="sm" /> : done ? <Icon name="check" size="sm" /> : <span className="dot dot--pulse" />}
                  </span>
                  <span className="ph-up-name">{item.name}</span>
                  <span className="ph-up-state">{item.state}</span>
                </li>
              )
            })}
          </ul>
        ) : null}

        <div className="ph-toolbar rise" style={{ '--i': 1 } as CSSProperties}>
          <div className="segmented" role="tablist">
            {(['pending', 'accepted', 'all'] as const).map((key) => (
              <button key={key} type="button" role="tab" className={activeTab === key ? 'is-active' : 'ph-tab'} aria-selected={activeTab === key} onClick={() => setTab(key)}>
                {t(`moderation.tab.${key}`)}
                <span className={key === 'pending' && counts.pending > 0 ? 'count count--hot' : 'count'}>{counts[key]}</span>
              </button>
            ))}
          </div>
          {activeTab === 'pending' && counts.pending > 0 ? <p className="ph-tip muted">{t('moderation.tip')}</p> : null}
        </div>

        {failure ? (
          <p className="form-error" role="alert">
            {failure}
          </p>
        ) : null}

        {!photos.data && !photos.error ? (
          <div className="ph-grid" role="status">
            <span className="visually-hidden">{t('common.loading')}</span>
            {Array.from({ length: SKELETON_TILES }, (_, index) => (
              <div className="ph-skel" aria-hidden="true" key={index} />
            ))}
          </div>
        ) : null}

        {photos.data && visible.length === 0 ? (
          activeTab === 'pending' ? (
            <section className="card ph-empty rise" aria-live="polite">
              <span className="ph-empty-art ph-empty-art--done" aria-hidden="true">
                <Icon name="check" size="lg" />
                <Icon name="sparkle" size="sm" className="ph-spark ph-spark--a" />
                <Icon name="sparkle" size="sm" className="ph-spark ph-spark--b" />
                <Icon name="sparkle" size="sm" className="ph-spark ph-spark--c" />
              </span>
              <h2>{t('moderation.emptyPending')}</h2>
              <p>{t('moderation.emptyLede')}</p>
            </section>
          ) : (
            <section className="card ph-empty rise" aria-live="polite">
              <span className="ph-empty-art" aria-hidden="true">
                <Icon name="images" size="lg" />
              </span>
              <h2>{t('moderation.empty')}</h2>
              <p>{t('moderation.emptyLede')}</p>
            </section>
          )
        ) : null}

        {flat.length > 0 ? (
          <section className="ph-grid" aria-label={t('moderation.title')}>
            {grouped.map((group) => (
              <div className="ph-group" key={group[0]!.id}>
                {group.map((photo) => (
                  <PhotoTile
                    key={photo.id}
                    photo={photo}
                    index={flatIndex.get(photo.id) ?? 0}
                    selected={selected.has(photo.id)}
                    showStatus={activeTab === 'all'}
                    busy={busy}
                    now={Date.now()}
                    onToggle={toggle}
                    onOpen={(photoId) => setLight({ id: photoId, index: flatIndex.get(photoId) ?? 0 })}
                    onDecide={(photoId, action) => void decide([photoId], action)}
                    onDelete={(photoId) => remove([photoId])}
                    onRegroup={(target, action) => void regroup(target, action)}
                  />
                ))}
              </div>
            ))}
          </section>
        ) : null}
      </main>

      {showBulk ? (
        <div className="ph-bulk-wrap">
          <div className="ph-bulk glass" role="toolbar" aria-label={t('moderation.bulk')}>
            <button type="button" className="ph-bulk-count" onClick={() => setSelected(new Set())}>
              <b>{t('moderation.selected', { count: selectedVisible.length })}</b>
              <small>{t('moderation.clearSelection')}</small>
            </button>
            <button type="button" className="icon-btn ph-bulk-del" aria-label={t('moderation.delete')} disabled={busy} onClick={() => remove(selectedVisible.map((photo) => photo.id))}>
              <Icon name="trash" />
            </button>
            {selectedPending.length > 0 ? (
              <>
                <button type="button" className="btn btn--ghost ph-bulk-reject" disabled={busy} onClick={() => void decide(selectedPending.map((photo) => photo.id), 'reject')}>
                  <Icon name="x" size="sm" />
                  <span className="ph-bulk-lbl">{t('moderation.reject')}</span>
                </button>
                <button type="button" className="btn btn--green" disabled={busy} onClick={() => void decide(selectedPending.map((photo) => photo.id), 'accept')}>
                  <Icon name="check" size="sm" />
                  {t('moderation.accept')}
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="toast-stack ph-toasts" aria-live="polite">
        {deleteToasts.map(([key, pending]) => (
          <div className="toast" key={key}>
            <span>{t('moderation.deleted', { count: pending.ids.length })}</span>
            <button type="button" className="text-button" onClick={() => undo(key)}>
              {t('moderation.undo')}
            </button>
          </div>
        ))}
      </div>

      {lightPhoto ? (
        <PhotoLightbox
          photo={lightPhoto}
          index={lightIndex}
          total={flat.length}
          busy={busy}
          onClose={() => setLight(null)}
          onStep={(delta) => {
            const next = flat[lightIndex + delta]
            if (next) setLight({ id: next.id, index: lightIndex + delta })
          }}
          onDecide={(photoId, action) => void decide([photoId], action)}
        />
      ) : null}
    </HostShell>
  )
}

export default function PhotosPage({ id }: Readonly<{ id?: string }>) {
  return id ? <Moderation key={id} id={id} /> : <HostShell>{null}</HostShell>
}
