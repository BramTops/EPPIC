import { useEffect, useRef } from 'react'

import type { HostPhoto } from '../../../shared/types'
import { useI18n } from '../../i18n'
import { formatDateTime } from '../../lib/time'
import { Icon } from '../../ui/Icon'

type Props = Readonly<{
  photo: HostPhoto
  index: number
  total: number
  busy: boolean
  onClose: () => void
  onStep: (delta: -1 | 1) => void
  onDecide: (id: string, action: 'accept' | 'reject') => void
}>

const SWIPE_PX = 50

/**
 * Full-size viewer. A native modal <dialog> provides the focus trap, Escape and
 * the inert page behind it; focus goes back to the opener on close.
 */
export function PhotoLightbox({ photo, index, total, busy, onClose, onStep, onDecide }: Props) {
  const { t, locale } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const swipeStart = useRef<number | null>(null)

  useEffect(() => {
    const element = dialog.current
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (element && !element.open) element.showModal()
    // Unmounting removes an open modal from the top layer; no close() here, it would fire onClose.
    return () => {
      if (opener?.isConnected && !element?.contains(opener)) opener.focus()
    }
  }, [])

  const pending = photo.status === 'pending'

  return (
    <dialog
      ref={dialog}
      className="ph-lightbox"
      aria-modal="true"
      aria-label={t('moderation.lightbox')}
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' && index > 0) onStep(-1)
        if (event.key === 'ArrowRight' && index < total - 1) onStep(1)
      }}
    >
      <header className="ph-lb-bar">
        <p className="ph-lb-count" aria-live="polite">
          {t('moderation.position', { index: index + 1, total })}
        </p>
        <a className="icon-btn ph-lb-btn" href={photo.fullUrl} target="_blank" rel="noreferrer" aria-label={t('moderation.openFull')}>
          <Icon name="external" />
        </a>
        <button type="button" className="icon-btn ph-lb-btn" aria-label={t('moderation.close')} onClick={() => dialog.current?.close()}>
          <Icon name="x" />
        </button>
      </header>

      <div
        className="ph-lb-stage"
        onClick={(click) => {
          if (click.target === click.currentTarget) dialog.current?.close()
        }}
        onTouchStart={(touch) => {
          swipeStart.current = touch.touches[0]?.clientX ?? null
        }}
        onTouchEnd={(touch) => {
          const start = swipeStart.current
          const end = touch.changedTouches[0]?.clientX
          swipeStart.current = null
          if (start === null || end === undefined || Math.abs(end - start) < SWIPE_PX) return
          if (end < start && index < total - 1) onStep(1)
          if (end > start && index > 0) onStep(-1)
        }}
      >
        <button type="button" className="icon-btn ph-lb-btn ph-lb-nav ph-lb-nav--prev" aria-label={t('moderation.prev')} disabled={index === 0} onClick={() => onStep(-1)}>
          <Icon name="chevron" />
        </button>
        <img key={photo.id} className="ph-lb-img" src={photo.fullUrl} alt={t('moderation.photoAlt', { time: formatDateTime(photo.createdAt, locale) })} style={{ backgroundImage: `url("${photo.thumbUrl}")` }} />
        <button type="button" className="icon-btn ph-lb-btn ph-lb-nav ph-lb-nav--next" aria-label={t('moderation.next')} disabled={index >= total - 1} onClick={() => onStep(1)}>
          <Icon name="chevron" />
        </button>
      </div>

      <footer className="ph-lb-foot">
        <span className="chip chip--glass">
          {photo.hostUpload ? t('moderation.hostUpload') : formatDateTime(photo.createdAt, locale)}
        </span>
        {pending ? (
          <div className="ph-lb-acts">
            <button type="button" className="btn btn--glass" disabled={busy} onClick={() => onDecide(photo.id, 'reject')}>
              <Icon name="x" size="sm" />
              {t('moderation.reject')}
            </button>
            <button type="button" className="btn btn--green" disabled={busy} onClick={() => onDecide(photo.id, 'accept')}>
              <Icon name="check" size="sm" />
              {t('moderation.accept')}
            </button>
          </div>
        ) : null}
      </footer>
    </dialog>
  )
}
