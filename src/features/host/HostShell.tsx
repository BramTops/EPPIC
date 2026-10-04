import { createContext, useContext, useState, type ReactNode } from 'react'

import type { Account, EventSummary } from '../../../shared/types'
import { Link, navigate, usePath } from '../../app/router'
import { LanguageSwitch, useI18n } from '../../i18n'
import { api, ApiError } from '../../lib/api'
import { useResource, type Resource } from '../../lib/use-resource'
import { Icon, type IconName } from '../../ui/Icon'
import { ThemeToggle } from '../../ui/theme'
import { useAuth } from '../auth/AuthProvider'
import './shell.css'

type Shell = Readonly<{
  account: Account
  /** The host's events, shared by the navigation badges and the event list. */
  events: Resource<EventSummary[]>
  signOut: () => Promise<void>
  leaving: boolean
  leaveError: string | null
}>

const ShellContext = createContext<Shell | null>(null)

function useShell(): Shell {
  const shell = useContext(ShellContext)
  if (!shell) throw new Error('Host hooks must be used inside HostShell')
  return shell
}

export const useAccount = (): Account => useShell().account
export const useHostEvents = (): Resource<EventSummary[]> => useShell().events
export const useSignOut = () => {
  const { signOut, leaving, leaveError } = useShell()
  return { signOut, leaving, leaveError }
}

/** Two letters for the avatar, taken from the email's local part. */
export const initials = (email: string): string =>
  (email.split('@')[0]?.replace(/[^a-z0-9]/gi, '').slice(0, 2) || '?').toUpperCase()

function Gate({ title, children }: Readonly<{ title: string; children?: ReactNode }>) {
  const { t } = useI18n()
  return (
    <main className="centered-page">
      <section className="panel auth-panel rise" aria-live="polite">
        <span className="brand gate-brand">
          <span className="brand-mark" aria-hidden="true">E</span>
          EPPIC
        </span>
        <p className="eyebrow">{t('host.area')}</p>
        <h1 className="page-title">{title}</h1>
        {children}
      </section>
    </main>
  )
}

type NavItem = Readonly<{ href: string; label: string; icon: IconName; active: boolean; badge?: number }>

/**
 * Mobile app bar. Without children it greets the host; pages with their own
 * context (a back button, a title, actions) pass them in.
 */
export function HostAppBar({ children }: Readonly<{ children?: ReactNode }>) {
  const { t } = useI18n()
  const account = useAccount()
  return (
    <header className="host-appbar">
      {children ?? (
        <>
          <span className="host-hello">
            <span className="avatar" aria-hidden="true">{initials(account.email)}</span>
            <span>
              <small>{t('host.area')}</small>
              <b>{account.email}</b>
            </span>
          </span>
          <ThemeToggle />
        </>
      )}
    </header>
  )
}

/**
 * Session gate, account context and navigation for every host and admin page:
 * a sidebar on desktop, a floating tab bar with a create button on phones.
 */
export function HostShell({ children, fab }: Readonly<{ children: ReactNode; fab?: ReactNode }>) {
  const { t } = useI18n()
  const path = usePath()
  const { loading, session, signOut } = useAuth()
  const [leaving, setLeaving] = useState(false)
  const [leaveError, setLeaveError] = useState<string | null>(null)
  const account = useResource(() => (session ? api.account.get() : Promise.resolve(undefined)), [session?.user.id])
  const events = useResource(() => (account.data ? api.events.list() : Promise.resolve([])), [account.data?.email])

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
        <Link className="btn btn--primary gate-action" href="/host/sign-in">
          {t('host.toSignIn')}
        </Link>
      </Gate>
    )
  }
  if (account.error instanceof ApiError && account.error.code === 'suspended') {
    return (
      <Gate title={t('host.suspended')}>
        <p className="lede compact">{t('host.suspendedLede')}</p>
        <button type="button" className="btn btn--ghost gate-action" disabled={leaving} onClick={() => void leave()}>
          <Icon name="logout" size="sm" />
          {t('host.signOut')}
        </button>
        {leaveError ? <p className="form-error" role="alert">{leaveError}</p> : null}
      </Gate>
    )
  }
  if (!account.data) {
    return <Gate title={account.error ? t('error.internal_error') : t('common.loading')} />
  }

  const pending = events.data?.reduce((sum, event) => sum + event.pendingCount, 0) ?? 0
  const onPhotos = path === '/host/photos' || /^\/host\/events\/[^/]+\/photos$/.test(path)
  const items: NavItem[] = [
    { href: '/host/events', label: t('host.events'), icon: 'calendar', active: !onPhotos && /^\/host(\/events.*)?$/.test(path), badge: pending },
    { href: '/host/photos', label: t('host.photos'), icon: 'images', active: onPhotos, badge: pending },
    { href: '/host/account', label: t('host.account'), icon: 'user', active: path === '/host/account' },
    ...(account.data.isAdmin ? [{ href: '/admin', label: t('host.admin'), icon: 'chart' as const, active: path === '/admin' }] : []),
  ]
  // The sidebar has room for the full list; the "Photos" shortcut is a phone convenience.
  const sidebarItems = items.filter((item) => item.href !== '/host/photos')
  const [first, second, ...rest] = items
  const shell: Shell = { account: account.data, events, signOut: leave, leaving, leaveError }

  return (
    <ShellContext.Provider value={shell}>
      <div className="host-shell">
        <aside className="host-sidebar">
          <div className="host-me">
            <span className="avatar" aria-hidden="true">{initials(account.data.email)}</span>
            <b title={account.data.email}>{account.data.email}</b>
            <span className="status-ring" aria-hidden="true" />
          </div>
          <nav aria-label={t('host.navigation')}>
            {sidebarItems.map((item) => (
              <Link key={item.href} href={item.href} className={item.active ? 'is-active' : undefined} aria-current={item.active ? 'page' : undefined}>
                <Icon name={item.icon} />
                {item.label}
                {item.badge ? (
                  <span className="count-badge" aria-label={t('host.pending', { count: item.badge })}>
                    {item.badge}
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>
          <div className="host-sidebar-foot">
            <div className="host-switches">
              <LanguageSwitch />
              <ThemeToggle />
            </div>
            <button type="button" className="text-button" disabled={leaving} onClick={() => void leave()}>
              <Icon name="logout" size="sm" />
              {t('host.signOut')}
            </button>
            {leaveError ? <p className="form-error" role="alert">{leaveError}</p> : null}
          </div>
        </aside>

        <div className="host-body">{children}</div>

        <nav className="host-tabbar glass" aria-label={t('host.navigation')}>
          {[first!, second!].map((item) => (
            <TabLink key={item.href} item={item} />
          ))}
          {fab ?? (
            <Link className="host-fab" href="/host/events/new" aria-label={t('host.create')}>
              <Icon name="plus" />
            </Link>
          )}
          {rest.map((item) => (
            <TabLink key={item.href} item={item} />
          ))}
        </nav>
      </div>
    </ShellContext.Provider>
  )
}

function TabLink({ item }: Readonly<{ item: NavItem }>) {
  return (
    <Link href={item.href} className={item.active ? 'is-active' : undefined} aria-current={item.active ? 'page' : undefined}>
      <span className="host-tab-icon">
        <Icon name={item.icon} />
        {item.badge && item.href === '/host/photos' ? <span className="host-tab-dot" aria-hidden="true" /> : null}
      </span>
      {item.label}
    </Link>
  )
}
