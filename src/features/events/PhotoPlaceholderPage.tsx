import { HostShell } from './HostShell'

export function PhotoPlaceholderPage({ eventId }: Readonly<{ eventId: string }>) {
  return (
    <HostShell>
      <main className="host-main">
        <a className="back-link" href={`/host/events/${eventId}`}>
          Back to event
        </a>
        <section className="panel empty-state">
          <p className="eyebrow">M3 preview</p>
          <h1 className="page-title">No photo area yet</h1>
          <p>Guest uploads and host moderation arrive in the next milestone.</p>
        </section>
      </main>
    </HostShell>
  )
}
