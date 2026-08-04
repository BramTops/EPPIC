import { useEffect } from 'react'

import { useAuth } from './AuthProvider'

export function AuthCallbackPage() {
  const { loading, session } = useAuth()
  const queryParameters = new URLSearchParams(window.location.search)
  const hashParameters = new URLSearchParams(window.location.hash.slice(1))
  const callbackError =
    queryParameters.get('error_description') ??
    queryParameters.get('error') ??
    hashParameters.get('error_description') ??
    hashParameters.get('error')

  useEffect(() => {
    if (!loading && session) window.location.replace('/host/events')
  }, [loading, session])

  if (callbackError || (!loading && !session)) {
    return (
      <main className="centered-page">
        <section className="panel auth-panel">
          <p className="eyebrow">Sign-in failed</p>
          <h1 className="page-title">Link invalid or expired</h1>
          <p className="lede compact">Request a fresh email and use its newest link or code.</p>
          <a className="button-link" href="/host/sign-in">
            Return to sign-in
          </a>
        </section>
      </main>
    )
  }

  return (
    <main className="centered-page">
      <section className="panel auth-panel" aria-live="polite">
        <p className="eyebrow">Signing in</p>
        <h1 className="page-title">Checking your link…</h1>
        <p className="lede compact">This should take only a moment.</p>
      </section>
    </main>
  )
}
