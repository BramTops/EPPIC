import { Analytics } from '@vercel/analytics/react'
import { lazy, Suspense, useEffect, type ComponentType, type LazyExoticComponent } from 'react'

import { browserEnvironmentNames, validateBrowserEnvironment } from '../config/browser-env'
import { I18nProvider, useI18n } from '../i18n'
import { Icon } from '../ui/Icon'
import { Link, usePath } from './router'
import './app.css'

// Every page is its own chunk: a guest opening a join link on a slow phone
// downloads only the join page, not the host dashboard or admin tools.
type Page = LazyExoticComponent<ComponentType<{ id?: string }>>
const page = (load: () => Promise<{ default: ComponentType<{ id?: string }> }>): Page => lazy(load)

const Landing = page(() => import('../features/landing/LandingPage'))
const Legal = page(() => import('../features/legal/LegalPage'))
const SignIn = page(() => import('../features/auth/SignInPage'))
const AuthCallback = page(() => import('../features/auth/AuthCallbackPage'))
const EventList = page(() => import('../features/host/EventListPage'))
const EventEditor = page(() => import('../features/host/EventEditorPage'))
const Photos = page(() => import('../features/host/PhotosPage'))
const Account = page(() => import('../features/host/AccountPage'))
const PhotosShortcut = page(() => import('../features/host/PhotosShortcutPage'))
const Admin = page(() => import('../features/admin/AdminPage'))
const Join = page(() => import('../features/join/JoinPage'))
const Show = page(() => import('../features/show/ShowPage'))
const AuthProvider = lazy(() => import('../features/auth/AuthProvider'))

const ROUTES: readonly [RegExp, Page, boolean][] = [
  [/^\/$/, Landing, false],
  [/^\/(privacy|terms)$/, Legal, false],
  [/^\/join$/, Join, false],
  [/^\/show$/, Show, false],
  [/^\/host\/sign-in$/, SignIn, true],
  [/^\/auth\/callback$/, AuthCallback, true],
  [/^\/host(?:\/events)?$/, EventList, true],
  [/^\/host\/events\/new$/, EventEditor, true],
  [/^\/host\/events\/([0-9a-f-]{36})$/, EventEditor, true],
  [/^\/host\/events\/([0-9a-f-]{36})\/photos$/, Photos, true],
  [/^\/host\/photos$/, PhotosShortcut, true],
  [/^\/host\/account$/, Account, true],
  [/^\/admin$/, Admin, true],
]

/** Branded pulse; fades in only after a short delay so fast chunk loads never flash it. */
function Loading() {
  const { t } = useI18n()
  return (
    <div className="centered-page app-loading" role="status">
      <span className="app-loading-mark" aria-hidden="true">
        <span className="brand-mark">E</span>
      </span>
      <p className="loading-copy">{t('common.loading')}</p>
    </div>
  )
}

function NotFound() {
  const { t } = useI18n()
  return (
    <main className="centered-page app-state">
      <section className="card app-state-card rise" aria-labelledby="not-found-title">
        <span className="app-state-code gradient-text" aria-hidden="true">404</span>
        <p className="eyebrow">{t('notFound.eyebrow')}</p>
        <h1 id="not-found-title" className="page-title">{t('notFound.title')}</h1>
        <p className="lede compact">{t('notFound.body')}</p>
        <Link className="btn btn--primary" href="/">
          <Icon name="back" size="sm" />
          {t('common.backHome')}
        </Link>
      </section>
    </main>
  )
}

function Router() {
  const path = usePath()
  useEffect(() => {
    const robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]') ?? document.createElement('meta')
    robots.name = 'robots'
    robots.content = /^\/(join|show|host|admin|auth)(\/|$)/.test(path) ? 'noindex, nofollow, noarchive' : 'index, follow'
    if (!robots.isConnected) document.head.append(robots)
  }, [path])
  const route = ROUTES.map(([pattern, Component, auth]) => ({ match: pattern.exec(path), Component, auth })).find(
    (candidate) => candidate.match,
  )
  if (!route) return <NotFound />

  const content = <route.Component key={path} id={route.match?.[1]} />
  return <Suspense fallback={<Loading />}>{route.auth ? <AuthProvider>{content}</AuthProvider> : content}</Suspense>
}

// Rendered outside I18nProvider (developer-facing), so the copy stays English.
function ConfigurationPage({ issues }: Readonly<{ issues: readonly string[] }>) {
  return (
    <main className="centered-page app-state">
      <section className="card app-state-card" aria-labelledby="configuration-title">
        <span className="tile tile--coral app-state-icon" aria-hidden="true">
          <Icon name="settings" />
        </span>
        <p className="eyebrow">Configuration needed</p>
        <h1 id="configuration-title" className="page-title">
          Set <strong>browser values</strong>
        </h1>
        <p className="lede compact">
          Copy <code>.env.example</code> to <code>.env.local</code> and configure{' '}
          {browserEnvironmentNames.map((name, index) => (
            <span key={name}>
              {index ? ', ' : null}
              <code>{name}</code>
            </span>
          ))}
          .
        </p>
        <ul className="app-issues">
          {issues.map((issue) => (
            <li key={issue}>
              <Icon name="warning" size="sm" />
              {issue}
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}

// Capability tokens live in URL fragments and export tickets in queries;
// analytics only ever sees the bare path.
const withoutSecrets = <T extends { url: string }>(event: T): T => ({ ...event, url: event.url.replace(/[?#].*$/, '') })

export function App() {
  const environment = validateBrowserEnvironment()
  if (!environment.value) return <ConfigurationPage issues={environment.issues} />

  return (
    <I18nProvider>
      <Router />
      <Analytics beforeSend={withoutSecrets} />
    </I18nProvider>
  )
}

export { withoutSecrets }
