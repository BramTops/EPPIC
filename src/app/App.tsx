import { Analytics } from '@vercel/analytics/react'
import { validateBrowserEnvironment, browserEnvironmentNames } from '../config/browser-env'
import { AuthCallbackPage } from '../features/auth/AuthCallbackPage'
import { AuthProvider } from '../features/auth/AuthProvider'
import { SignInPage } from '../features/auth/SignInPage'
import { EventEditorPage } from '../features/events/EventEditorPage'
import { EventListPage } from '../features/events/EventListPage'
import { HostGate } from '../features/events/HostGate'
import { JoinPage } from '../features/join/JoinPage'
import { PhotoListPage } from '../features/photos/PhotoListPage'

function SiteHeader() {
  return (
    <header className="site-header">
      <a className="brand" href="/" aria-label="EPPIC home">
        <span className="brand-mark" aria-hidden="true">
          E
        </span>
        <span>EPPIC</span>
      </a>
      <nav aria-label="Main navigation">
        <a href="/host/sign-in">Host sign-in</a>
      </nav>
    </header>
  )
}

function LandingPage() {
  return (
    <div className="app-shell">
      <SiteHeader />
      <main className="landing-main">
        <section className="hero">
          <p className="eyebrow">Shared moments, one screen</p>
          <h1>Photos from everyone. Together, while it happens.</h1>
          <p className="lede">
            EPPIC lets party guests add photos to a private shared slideshow while the event is
            happening.
          </p>
          <div className="hero-actions">
            <a className="button-link" href="/host/sign-in">
              Host sign-in
            </a>
          </div>
        </section>
        <aside className="panel landing-note">
          <p className="status-label">Joining an event?</p>
          <p>Guests participate through a private link supplied by the host.</p>
        </aside>
      </main>
      <footer>Invite-only lean beta</footer>
    </div>
  )
}

function FutureRoute({ kind }: Readonly<{ kind: 'join' | 'show' }>) {
  return (
    <div className="app-shell">
      <SiteHeader />
      <main className="centered-page embedded">
        <section className="panel auth-panel">
          <p className="eyebrow">{kind === 'join' ? 'Guest route' : 'Slideshow route'}</p>
          <h1 className="page-title">{kind === 'join' ? 'Uploads arrive in M3' : 'Slideshow arrives in M4'}</h1>
          <p className="lede compact">This private-link route is reserved and ready for its next milestone.</p>
        </section>
      </main>
    </div>
  )
}

function ConfigurationPage({ issues }: Readonly<{ issues: readonly string[] }>) {
  return (
    <main className="centered-page">
      <section className="panel auth-panel">
        <p className="eyebrow">Configuration needed</p>
        <h1 className="page-title">Set local browser values</h1>
        <p className="lede compact">
          Copy <code>.env.example</code> to <code>.env.local</code> and configure{' '}
          {browserEnvironmentNames.join(', ')}.
        </p>
        <ul className="issue-list">
          {issues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      </section>
    </main>
  )
}

function HostRoute({ children }: Readonly<{ children: ReactNode }>) {
  return <HostGate>{children}</HostGate>
}

function AppRouter() {
  const pathname = window.location.pathname.replace(/\/$/, '') || '/'

  if (pathname === '/') return <LandingPage />
  if (pathname === '/join') return <JoinPage />
  if (pathname === '/show') return <FutureRoute kind="show" />
  if (pathname === '/host/sign-in') return <SignInPage />
  if (pathname === '/auth/callback') return <AuthCallbackPage />
  if (pathname === '/host' || pathname === '/host/events') {
    return (
      <HostRoute>
        <EventListPage />
      </HostRoute>
    )
  }
  if (pathname === '/host/events/new') {
    return (
      <HostRoute>
        <EventEditorPage />
      </HostRoute>
    )
  }

  const photoMatch = pathname.match(/^\/host\/events\/([0-9a-f-]+)\/photos$/i)
  if (photoMatch?.[1]) {
    return (
      <HostRoute>
        <PhotoListPage eventId={photoMatch[1]} />
      </HostRoute>
    )
  }

  const eventMatch = pathname.match(/^\/host\/events\/([0-9a-f-]+)$/i)
  if (eventMatch?.[1]) {
    return (
      <HostRoute>
        <EventEditorPage eventId={eventMatch[1]} />
      </HostRoute>
    )
  }

  return (
    <main className="centered-page">
      <section className="panel auth-panel">
        <p className="eyebrow">Not found</p>
        <h1 className="page-title">This page does not exist</h1>
        <a className="button-link" href="/">
          Return home
        </a>
      </section>
    </main>
  )
}

export function App() {
  const environment = validateBrowserEnvironment()
  if (!environment.value) return <ConfigurationPage issues={environment.issues} />

  return (
    <AuthProvider>
      <AppRouter />
      <Analytics />
    </AuthProvider>
  )
}
import type { ReactNode } from 'react'
