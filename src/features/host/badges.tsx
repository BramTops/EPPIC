import type { EventPhase } from '../../../shared/rules'
import type { Role } from '../../../shared/types'
import { useI18n } from '../../i18n'

export function EventBadges({ phase, enabled, role }: Readonly<{ phase: EventPhase; enabled: boolean; role: Role }>) {
  const { t } = useI18n()
  return (
    <span className="badge-row">
      <span className={`status-badge status-badge--${phase}`}>{t(`phase.${phase}`)}</span>
      {!enabled ? <span className="status-badge status-badge--disabled">{t('phase.disabled')}</span> : null}
      <span className="status-badge status-badge--role">{t(role === 'owner' ? 'role.owner' : 'role.cohost')}</span>
    </span>
  )
}
