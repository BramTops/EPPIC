import { createContext, useContext, useState, type ReactNode } from 'react'

import type { Account } from '../../../shared/types'
import { Link, navigate } from '../../app/router'
import { LanguageSwitch, useI18n } from '../../i18n'
import { api, ApiError } from '../../lib/api'
import { useResource } from '../../lib/use-resource'
import { useAuth } from '../auth/AuthProvider'

const AccountContext = createContext<Account | null>(null)

export function useAccount(): Account {
  const account = useContext(AccountContext)
  if (!account) throw new Error('useAccount must be used inside HostShell')
  return account
}

function Gate({ title, children }: Readonly<{ title: string; children?: ReactNode }>) {
  const { t } = useI18n()
  return (
    <main className="centered-page">
      <section className="panel auth-panel" aria-live="polite">
        <p className="eyebrow">{t('host.area')}</p>
        <h1 className="page-title">{title}</h1>
        {children}
      </section>
    </main>
  )
}

/** Header, session gate and account context for every host and admin page. */
export function HostShell({ children }: Readonly<{ children: ReactNode }>) {
  const { t } = useI18n()
  const { loading, session, signOut } = useAuth()
  const [leaving, setLeaving] = useState(false)
  const [leaveError, setLeaveError] = useState<string | null>(null)
  const account = useResource(() => (session ? api.account.get() : Promise.resolve(undefined)), [session?.user.id])

  async function leave() {
    setLeaving(true)
    setLeaveError(null)
    try {
      await signOut()
      navigate('/host/sign-in', true)
    } catch {
      setLeaveError(t('host.signOutFailed'))
    } finally {
      setLeaving(false)
    }
  }

  if (loading) return <Gate title={t('common.loading')} />
  if (!session) {
    return (
      <Gate title={t('host.signInRequired')}>
        <p className="lede compact">{t('host.signInLede')}</p>
        <Link className="button-link" href="/host/sign-in">
          {t('host.toSignIn')}
        </Link>
      </Gate>
    )
  }
  if (account.error instanceof ApiError && account.error.code === 'suspended') {
    return (
      <Gate title={t('host.suspended')}>
        <p className="lede compact">{t('host.suspendedLede')}</p>
        <button type="button" disabled={leaving} onClick={() => void leave()}>
          {t('host.signOut')}
        </button>
        {leaveError ? <p className="form-error" role="alert">{leaveError}</p> : null}
      </Gate>
    )
  }

  return (
    <div className="host-shell">
      <header className="site-header host-header">
        <Link className="brand" href="/host/events" aria-label="EPPIC">
          <span className="brand-mark" aria-hidden="true">
            E
          </span>
          <span>EPPIC</span>
        </Link>
        <nav className="host-nav" aria-label={t('host.navigation')}>
          <Link href="/host/events">{t('host.events')}</Link>
          <Link href="/host/account">{t('host.account')}</Link>
          {account.data?.isAdmin ? <Link href="/admin">{t('host.admin')}</Link> : null}
        </nav>
        <div className="host-account">
          <span>{session.user.email}</span>
          <LanguageSwitch />
          <button type="button" className="text-button" disabled={leaving} onClick={() => void leave()}>
            {t('host.signOut')}
          </button>
        </div>
      </header>
      {leaveError ? <p className="form-error" role="alert">{leaveError}</p> : null}
      {account.data ? (
        <AccountContext.Provider value={account.data}>{children}</AccountContext.Provider>
      ) : (
        <p className="loading-copy">{account.error ? t('error.internal_error') : t('common.loading')}</p>
      )}
    </div>
  )
}
