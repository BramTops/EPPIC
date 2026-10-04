import { useEffect } from 'react'

import { eventPhase } from '../../../shared/rules'
import type { EventSummary } from '../../../shared/types'
import { Link, navigate } from '../../app/router'
import { useI18n } from '../../i18n'
import { Icon } from '../../ui/Icon'
import { HostAppBar, HostShell, useHostEvents } from './HostShell'

/** Live events first, then the most photos awaiting approval, then the nearest date. */
export function mostRelevantEvent(events: readonly EventSummary[], now = Date.now()): EventSummary | undefined {
  const rank = (event: EventSummary) => {
    const phase = eventPhase(event, now)
    if (phase === 'live') return 0
    if (event.pendingCount > 0) return 1
    return phase === 'upcoming' ? 2 : 3
  }
  const distance = (event: EventSummary) => Math.abs(Date.parse(event.startsAt) - now)
  return [...events]
    .filter((event) => event.enabled)
    .sort((a, b) => rank(a) - rank(b) || b.pendingCount - a.pendingCount || distance(a) - distance(b))[0]
}

function Shortcut() {
  const { t } = useI18n()
  const events = useHostEvents()
  const target = events.data ? mostRelevantEvent(events.data) : undefined

  useEffect(() => {
    if (target) navigate(`/host/events/${target.id}/photos`, true)
  }, [target])

  if (!events.data || target) return <p className="loading-copy host-main">{t('common.loading')}</p>
  return (
    <main className="host-main">
      <section className="panel empty-state rise">
        <h2>{t('events.emptyTitle')}</h2>
        <p>{t('events.emptyLede')}</p>
        <Link className="btn btn--primary" href="/host/events/new">
          <Icon name="plus" size="sm" />
          {t('events.createFirst')}
        </Link>
      </section>
    </main>
  )
}

/** Tab-bar "Photos": opens moderation for the event that most likely needs it. */
export default function PhotosShortcutPage() {
  return (
    <HostShell>
      <HostAppBar />
      <Shortcut />
    </HostShell>
  )
}
