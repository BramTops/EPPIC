import { useEffect, useState, type FormEvent } from 'react'

import { navigate } from '../../app/router'
import { useI18n } from '../../i18n'
import { api } from '../../lib/api'
import { getBrowserSupabaseClient } from '../../lib/supabase'
import { Icon } from '../../ui/Icon'
import { AuthLayout } from './AuthLayout'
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

  const step = sent ? 2 : 1

  return (
    <AuthLayout labelledBy="sign-in-title">
      <div className="auth-steps" aria-hidden="true">
        <span className="is-done" />
        <span className={sent ? 'is-done' : undefined} />
      </div>
      <p className="eyebrow">
        <span className="visually-hidden">{t('signIn.step', { step })} · </span>
        {t('signIn.eyebrow')}
      </p>

      {!sent ? (
        <div key="email" className="auth-step">
          <h1 id="sign-in-title" className="page-title auth-title">
            {t('signIn.titleLead')} <strong className="gradient-text">{t('signIn.titleStrong')}</strong>
          </h1>
          <p className="lede compact">{t('signIn.lede')}</p>
          <form onSubmit={requestEmail} className="stack-form">
            <label htmlFor="host-email">{t('signIn.email')}</label>
            <span className="auth-input">
              <Icon name="mail" size="sm" />
              <input
                id="host-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </span>
            <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
              {busy ? <span className="auth-spinner" aria-hidden="true" /> : null}
              {busy ? t('signIn.sending') : t('signIn.send')}
              {busy ? null : <Icon name="arrow" size="sm" />}
            </button>
          </form>
        </div>
      ) : (
        <div key="code" className="auth-step">
          <span className="auth-orb tile tile--violet" aria-hidden="true">
            <Icon name="mail" />
          </span>
          <h1 id="sign-in-title" className="page-title auth-title">
            <strong>{t('signIn.sentTitle')}</strong>
          </h1>
          <p className="chip auth-email" title={email.trim()}>
            <Icon name="mail" size="sm" />
            <span>{email.trim()}</span>
          </p>
          <p className="notice notice--success auth-notice" role="status">
            <Icon name="check" size="sm" />
            <span>{t('signIn.sent')}</span>
          </p>
          <form onSubmit={verifyCode} className="stack-form">
            <label htmlFor="host-otp">{t('signIn.code')}</label>
            <input
              id="host-otp"
              className="auth-otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6,8}"
              minLength={6}
              maxLength={8}
              required
              autoFocus
              placeholder="••••••"
              aria-describedby="host-otp-help"
              aria-invalid={error ? true : undefined}
              value={code}
              // Pasted codes often carry spaces; only digits can be valid.
              onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 8))}
            />
            <p id="host-otp-help" className="field-help">
              {t('signIn.codeHelp')}
            </p>
            <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
              {busy ? <span className="auth-spinner" aria-hidden="true" /> : <Icon name="lock" size="sm" />}
              {busy ? t('signIn.checking') : t('signIn.verify')}
            </button>
          </form>
          <button
            type="button"
            className="text-button auth-again"
            onClick={() => {
              setSent(false)
              setCode('')
              setError(null)
            }}
          >
            <Icon name="refresh" size="sm" />
            {t('signIn.again')}
          </button>
        </div>
      )}

      {error ? (
        <p className="form-error auth-error" role="alert">
          <Icon name="warning" size="sm" />
          <span>{error}</span>
        </p>
      ) : null}
    </AuthLayout>
  )
}
