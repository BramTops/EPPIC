import { useEffect } from 'react'

import { Link, navigate } from '../../app/router'
import { useI18n } from '../../i18n'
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
    <main className="centered-page">
      <section className="panel auth-panel" aria-live="polite">
        <p className="eyebrow">{t(failed ? 'callback.failedEyebrow' : 'callback.eyebrow')}</p>
        <h1 className="page-title">{t(failed ? 'callback.failedTitle' : 'callback.title')}</h1>
        {failed ? (
          <>
            <p className="lede compact">{t('callback.failedLede')}</p>
            <Link className="button-link" href="/host/sign-in">
              {t('callback.retry')}
            </Link>
          </>
        ) : null}
      </section>
    </main>
  )
}
