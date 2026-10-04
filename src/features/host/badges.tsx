import type { ReactNode } from 'react'

import type { EventPhase } from '../../../shared/rules'
import type { Role } from '../../../shared/types'
import { useI18n } from '../../i18n'

const PHASE_CHIP: Record<EventPhase, string> = { live: 'chip--coral', upcoming: 'chip--violet', ended: 'chip--cyan' }

/** Phase, availability and role chips; extra chips (e.g. a deletion deadline) go in `children`. */
export function EventBadges({ phase, enabled, role, children }: Readonly<{ phase: EventPhase; enabled: boolean; role: Role; children?: ReactNode }>) {
  const { t } = useI18n()
  return (
    <span className="badge-row">
      <span className={`chip ${PHASE_CHIP[phase]}`}>
        {phase === 'live' ? <span className="dot dot--pulse" aria-hidden="true" /> : null}
        {t(`phase.${phase}`)}
      </span>
      {!enabled ? <span className="chip chip--coral">{t('phase.disabled')}</span> : null}
      <span className="chip">{t(role === 'owner' ? 'role.owner' : 'role.cohost')}</span>
      {children}
    </span>
  )
}

const MINUTE = 60_000

/** Compact, locale-aware age of a photo: "Now", "4 min", "2 hr", "3 days". */
export function timeAgo(iso: string, locale: string, justNow: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(iso)) / MINUTE)
  if (!Number.isFinite(minutes) || minutes < 1) return justNow
  const [value, unit]: [number, string] = minutes < 60 ? [minutes, 'minute'] : minutes < 24 * 60 ? [Math.floor(minutes / 60), 'hour'] : [Math.floor(minutes / 1440), 'day']
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: unit === 'day' ? 'long' : 'short' }).format(value)
}
