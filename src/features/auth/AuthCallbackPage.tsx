import { useEffect } from 'react'

import { Link, navigate } from '../../app/router'
import { useI18n } from '../../i18n'
import { Icon } from '../../ui/Icon'
import { AuthLayout } from './AuthLayout'
import { useAuth } from './AuthProvider'

export default function AuthCallbackPage() {
  const { t } = useI18n()
  const { loading, session } = useAuth()
  const params = new URLSearchParams(`${location.search.slice(1)}&${location.hash.slice(1)}`)
  const failed = params.has('error') || params.has('error_description') || (!loading && !session)

  useEffect(() => {
    if (!loading && session) navigate('/host/events', true)
  }, [loading, session])

  return (
    <AuthLayout labelledBy="callback-title">
      <div className="auth-status" aria-live="polite">
        {failed ? (
          <div key="failed" className="auth-step">
            <span className="auth-orb tile tile--coral" aria-hidden="true">
              <Icon name="warning" />
            </span>
            <p className="eyebrow">{t('callback.failedEyebrow')}</p>
            <h1 id="callback-title" className="page-title auth-title">
              <strong>{t('callback.failedTitle')}</strong>
            </h1>
            <p className="lede compact">{t('callback.failedLede')}</p>
            <Link className="btn btn--primary btn--block auth-action" href="/host/sign-in">
              <Icon name="mail" size="sm" />
              {t('callback.retry')}
            </Link>
          </div>
        ) : (
          <div key="loading" className="auth-step auth-loading">
            <span className="auth-loader" aria-hidden="true">
              <span className="brand-mark">E</span>
            </span>
            <p className="eyebrow">{t('callback.eyebrow')}</p>
            <h1 id="callback-title" className="page-title auth-title">
              {t('callback.title')}
            </h1>
            <p className="lede compact">{t('callback.lede')}</p>
          </div>
        )}
      </div>
    </AuthLayout>
  )
}
