import { useEffect, useState, type FormEvent } from 'react'

import { getBrowserEnvironment } from '../../config/browser-env'
import { getBrowserSupabaseClient } from '../../lib/supabase'
import { useAuth } from './AuthProvider'

type SignInStep = 'email' | 'sent'

export function SignInPage() {
  const { session } = useAuth()
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [step, setStep] = useState<SignInStep>('email')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (session) window.location.replace('/host/events')
  }, [session])

  async function requestEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setMessage(null)

    const normalizedEmail = email.trim()
    try {
      await getBrowserSupabaseClient().auth.signInWithOtp({
        email: normalizedEmail,
        options: {
          emailRedirectTo: `${getBrowserEnvironment().appOrigin}/auth/callback`,
          shouldCreateUser: false,
        },
      })
      setEmail(normalizedEmail)
      setStep('sent')
    } catch {
      setStep('sent')
    } finally {
      setBusy(false)
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setMessage(null)

    try {
      const { error } = await getBrowserSupabaseClient().auth.verifyOtp({
        email,
        token: otp.trim(),
        type: 'email',
      })

      if (!error) {
        window.location.replace('/host/events')
        return
      }
    } catch {
      // Use the same safe failure message for provider and network failures.
    }

    setMessage('This code is invalid or expired. Request a new email and try again.')
    setBusy(false)
  }

  return (
    <main className="centered-page">
      <section className="panel auth-panel" aria-labelledby="sign-in-title">
        <p className="eyebrow">Invite-only beta</p>
        <h1 id="sign-in-title" className="page-title">
          Host sign-in
        </h1>
        <p className="lede compact">
          Use the email address invited by the EPPIC owner. No password needed.
        </p>

        {step === 'email' ? (
          <form onSubmit={requestEmail} className="stack-form">
            <label htmlFor="host-email">Email address</label>
            <input
              id="host-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <button type="submit" disabled={busy}>
              {busy ? 'Sending…' : 'Email me a sign-in link'}
            </button>
          </form>
        ) : (
          <div className="auth-sent">
            <p className="notice" role="status">
              If this email is eligible, check your inbox. Use the link or enter the code below.
            </p>
            <form onSubmit={verifyCode} className="stack-form">
              <label htmlFor="host-otp">One-time code</label>
              <input
                id="host-otp"
                name="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={otp}
                onChange={(event) => setOtp(event.target.value)}
              />
              <button type="submit" disabled={busy}>
                {busy ? 'Checking…' : 'Sign in with code'}
              </button>
            </form>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setStep('email')
                setOtp('')
                setMessage(null)
              }}
            >
              Use another email or request a new code
            </button>
          </div>
        )}

        {message ? (
          <p className="form-error" role="alert">
            {message}
          </p>
        ) : null}
        <a className="back-link" href="/">
          Back to EPPIC
        </a>
      </section>
    </main>
  )
}
