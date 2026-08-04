import { useMemo, useState } from 'react'

import { browserEnvironmentNames, validateBrowserEnvironment } from '../config/browser-env'
import { getSmokeRoute } from './route-content'

type ApiState = 'idle' | 'checking' | 'ready' | 'failed'

export function App() {
  const route = useMemo(() => getSmokeRoute(window.location.pathname), [])
  const environment = useMemo(() => validateBrowserEnvironment(), [])
  const [apiState, setApiState] = useState<ApiState>('idle')

  async function checkApi() {
    setApiState('checking')

    try {
      const response = await fetch('/api/events', {
        headers: { Accept: 'application/json' },
      })

      if (!response.ok) throw new Error('API smoke request failed')
      setApiState('ready')
    } catch {
      setApiState('failed')
    }
  }

  const environmentReady = environment.issues.length === 0

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="/" aria-label="EPPIC home">
          <span className="brand-mark" aria-hidden="true">
            E
          </span>
          <span>EPPIC</span>
        </a>
        <nav aria-label="Foundation routes">
          <a href="/join">Join</a>
          <a href="/show">Show</a>
          <a href="/host">Host</a>
        </nav>
      </header>

      <main>
        <section className="hero">
          <p className="eyebrow">{route.eyebrow}</p>
          <h1>{route.heading}</h1>
          <p className="lede">{route.message}</p>
          <div className="hero-actions">
            <button type="button" onClick={checkApi} disabled={apiState === 'checking'}>
              {apiState === 'checking' ? 'Checking API…' : 'Run API smoke check'}
            </button>
            <a href="/host/events">Open host placeholder</a>
          </div>
          <p className={`api-result api-result--${apiState}`} aria-live="polite">
            {apiState === 'idle' && 'API check has not run.'}
            {apiState === 'checking' && 'Contacting the M1 Function…'}
            {apiState === 'ready' && 'API Function responded safely.'}
            {apiState === 'failed' && 'API Function unavailable. Start the app with npm run dev.'}
          </p>
        </section>

        <aside className="status-card" aria-label="Foundation status">
          <p className="status-label">Foundation status</p>
          <dl>
            <div>
              <dt>Application</dt>
              <dd data-state="ready">Ready</dd>
            </div>
            <div>
              <dt>Route</dt>
              <dd>{window.location.pathname}</dd>
            </div>
            <div>
              <dt>Browser environment</dt>
              <dd data-state={environmentReady ? 'ready' : 'attention'}>
                {environmentReady ? 'Validated' : 'Needs local values'}
              </dd>
            </div>
          </dl>
          {!environmentReady && (
            <p className="environment-note">
              Copy <code>.env.example</code> to <code>.env.local</code> and set{' '}
              {browserEnvironmentNames.join(', ')}. Values are never displayed here.
            </p>
          )}
        </aside>
      </main>

      <footer>M1 foundation only · No events, uploads, or slideshow behavior yet.</footer>
    </div>
  )
}
