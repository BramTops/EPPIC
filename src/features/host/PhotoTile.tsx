import { useEffect, useRef, useState, type CSSProperties } from 'react'

import type { HostPhoto } from '../../../shared/types'
import { useI18n } from '../../i18n'
import { formatDateTime } from '../../lib/time'
import { Icon } from '../../ui/Icon'
import { timeAgo } from './badges'

export type RegroupAction = 'promote' | 'separate'

type Props = Readonly<{
  photo: HostPhoto
  index: number
  selected: boolean
  /** The "All" tab mixes both states, so tiles say which one they are in. */
  showStatus: boolean
  busy: boolean
  now: number
  onToggle: (id: string) => void
  onOpen: (id: string) => void
  onDecide: (id: string, action: 'accept' | 'reject') => void
  onDelete: (id: string) => void
  onRegroup: (photo: HostPhoto, action: RegroupAction) => void
}>

/** One moderation tile: photo, select toggle, chips and thumb-sized actions. */
export function PhotoTile({ photo, index, selected, showStatus, busy, now, onToggle, onOpen, onDecide, onDelete, onRegroup }: Props) {
  const { t, locale } = useI18n()
  const [menuOpen, setMenuOpen] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  const moreButton = useRef<HTMLButtonElement>(null)
  const pending = photo.status === 'pending'
  const suppressed = photo.groupId !== null
  const leader = !suppressed && photo.groupSize > 1

  useEffect(() => {
    if (!menuOpen) return
    menu.current?.querySelector<HTMLElement>('button')?.focus()
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target) && !moreButton.current?.contains(event.target)) setMenuOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menuOpen])

  const classes = ['ph', 'rise', selected ? 'is-selected' : '', suppressed ? 'ph--grouped' : '', menuOpen ? 'has-menu' : ''].filter(Boolean).join(' ')
  const created = formatDateTime(photo.createdAt, locale)

  return (
    <article
      className={classes}
      style={{ '--i': Math.min(index, 8) } as CSSProperties}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && menuOpen) {
          event.stopPropagation()
          setMenuOpen(false)
          moreButton.current?.focus()
        }
      }}
    >
      <div className="ph-media">
        <button type="button" className="ph-open" aria-haspopup="dialog" onClick={() => onOpen(photo.id)}>
          <img src={photo.thumbUrl} alt={t('moderation.photoAlt', { time: created })} loading="lazy" decoding="async" />
        </button>
      </div>

      <label className="ph-select">
        <input type="checkbox" checked={selected} onChange={() => onToggle(photo.id)} />
        <span className="ph-check" aria-hidden="true">
          <Icon name="check" />
        </span>
        <span className="visually-hidden">{t('moderation.select')}</span>
      </label>

      <div className="ph-tags ph-tags--top">
        <span className="chip chip--glass">
          {photo.hostUpload ? (
            <span className="ph-chip-text">{t('moderation.hostUpload')}</span>
          ) : (
            <time className="ph-chip-text" dateTime={photo.createdAt} title={created}>
              {timeAgo(photo.createdAt, locale, t('moderation.justNow'), now)}
            </time>
          )}
        </span>
      </div>

      {showStatus || leader || suppressed ? (
        <div className="ph-tags ph-tags--bottom">
          {showStatus ? (
            <span className="chip chip--glass">
              <span className={`dot ph-dot ph-dot--${photo.status}`} aria-hidden="true" />
              {t(`status.${photo.status}`)}
            </span>
          ) : null}
          {leader ? (
            <span className="chip chip--glass">
              <Icon name="group" size="sm" />
              <span aria-hidden="true">{t('moderation.similarShort', { count: photo.groupSize - 1 })}</span>
              <span className="visually-hidden">{t('moderation.similar', { count: photo.groupSize - 1 })}</span>
            </span>
          ) : null}
          {suppressed ? (
            <span className="chip chip--glass">
              <Icon name="group" size="sm" />
              <span aria-hidden="true">{t('moderation.groupedShort')}</span>
              <span className="visually-hidden">{t('moderation.suppressed')}</span>
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="ph-acts">
        {pending ? (
          <>
            <button type="button" className="ph-btn ph-btn--no" aria-label={t('moderation.reject')} disabled={busy} onClick={() => onDecide(photo.id, 'reject')}>
              <Icon name="x" />
            </button>
            <button type="button" className="ph-btn ph-btn--ok" aria-label={t('moderation.accept')} disabled={busy} onClick={() => onDecide(photo.id, 'accept')}>
              <Icon name="check" />
            </button>
          </>
        ) : (
          <button type="button" className="ph-btn ph-btn--del" aria-label={t('moderation.delete')} disabled={busy} onClick={() => onDelete(photo.id)}>
            <Icon name="trash" />
          </button>
        )}
        {suppressed ? (
          <button
            ref={moreButton}
            type="button"
            className="ph-btn ph-btn--more"
            aria-label={t('moderation.more')}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            disabled={busy}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <Icon name="more" />
          </button>
        ) : null}
      </div>

      {menuOpen ? (
        <div ref={menu} className="ph-menu" role="menu" aria-label={t('moderation.more')}>
          {(['promote', 'separate'] as const).map((action) => (
            <button
              key={action}
              type="button"
              className="ph-menu-item"
              role="menuitem"
              disabled={busy}
              onClick={() => {
                setMenuOpen(false)
                onRegroup(photo, action)
              }}
            >
              <Icon name={action === 'promote' ? 'sparkle' : 'image'} size="sm" />
              {t(`moderation.${action}`)}
            </button>
          ))}
        </div>
      ) : null}
    </article>
  )
}
