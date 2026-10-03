import { useEffect, useState, type FormEvent } from 'react'

import { Link, navigate } from '../../app/router'
import { LanguageSwitch, useI18n } from '../../i18n'
import { api } from '../../lib/api'
import { getBrowserSupabaseClient } from '../../lib/supabase'
import { useAuth } from './AuthProvider'

export default function SignInPage() {
  const { t } = useI18n()
  const { session } = useAuth()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (session) navigate('/host/events', true)
  }, [session])

  async function requestEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    // The API answers identically for eligible and ineligible addresses.
    await api.account.signIn(email.trim()).catch(() => undefined)
    setSent(true)
    setBusy(false)
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const { error: verifyError } = await getBrowserSupabaseClient()
      .auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' })
      .catch(() => ({ error: true }))
    if (!verifyError) return navigate('/host/events', true)
    setError(t('signIn.codeInvalid'))
    setBusy(false)
  }

  return (
    <main className="centered-page">
      <section className="panel auth-panel" aria-labelledby="sign-in-title">
        <p className="eyebrow">{t('signIn.eyebrow')}</p>
        <h1 id="sign-in-title" className="page-title">
          {t('signIn.title')}
        </h1>
        <p className="lede compact">{t('signIn.lede')}</p>

        {!sent ? (
          <form onSubmit={requestEmail} className="stack-form">
            <label htmlFor="host-email">{t('signIn.email')}</label>
            <input
              id="host-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <button type="submit" disabled={busy}>
              {busy ? t('signIn.sending') : t('signIn.send')}
            </button>
          </form>
        ) : (
          <div className="auth-sent">
            <p className="notice" role="status">
              {t('signIn.sent')}
            </p>
            <form onSubmit={verifyCode} className="stack-form">
              <label htmlFor="host-otp">{t('signIn.code')}</label>
              <input
                id="host-otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6,8}"
                maxLength={8}
                required
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
              <button type="submit" disabled={busy}>
                {busy ? t('signIn.checking') : t('signIn.verify')}
              </button>
            </form>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setSent(false)
                setCode('')
                setError(null)
              }}
            >
              {t('signIn.again')}
            </button>
          </div>
        )}

        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="auth-footer">
          <Link className="back-link" href="/">
            {t('common.backHome')}
          </Link>
          <LanguageSwitch />
        </div>
      </section>
    </main>
  )
}
