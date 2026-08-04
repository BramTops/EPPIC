import type { ReactNode } from 'react'

import { useAuth } from '../auth/AuthProvider'

export function HostGate({ children }: Readonly<{ children: ReactNode }>) {
  const { loading, session } = useAuth()

  if (loading) {
    return (
      <main className="centered-page">
        <section className="panel auth-panel" aria-live="polite">
          <p className="eyebrow">Host area</p>
          <h1 className="page-title">Loading session…</h1>
        </section>
      </main>
    )
  }

  if (!session) {
    return (
      <main className="centered-page">
        <section className="panel auth-panel">
          <p className="eyebrow">Host area</p>
          <h1 className="page-title">Sign in required</h1>
          <p className="lede compact">Use your invited host email to manage events.</p>
          <a className="button-link" href="/host/sign-in">
            Go to host sign-in
          </a>
        </section>
      </main>
    )
  }

  return children
}
