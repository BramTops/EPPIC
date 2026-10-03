import { Analytics } from '@vercel/analytics/react'
import { lazy, Suspense, useEffect, type ComponentType, type LazyExoticComponent } from 'react'

import { browserEnvironmentNames, validateBrowserEnvironment } from '../config/browser-env'
import { I18nProvider, useI18n } from '../i18n'
import { Link, usePath } from './router'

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
  [/^\/host\/account$/, Account, true],
  [/^\/admin$/, Admin, true],
]

function Loading() {
  const { t } = useI18n()
  return <p className="loading-copy centered-page">{t('common.loading')}</p>
}

function NotFound() {
  const { t } = useI18n()
  return (
    <main className="centered-page">
      <section className="panel auth-panel">
        <p className="eyebrow">{t('notFound.eyebrow')}</p>
        <h1 className="page-title">{t('notFound.title')}</h1>
        <Link className="button-link" href="/">
          {t('common.home')}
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

function ConfigurationPage({ issues }: Readonly<{ issues: readonly string[] }>) {
  return (
    <main className="centered-page">
      <section className="panel auth-panel">
        <p className="eyebrow">Configuration needed</p>
        <h1 className="page-title">Set browser values</h1>
        <p className="lede compact">
          Copy <code>.env.example</code> to <code>.env.local</code> and configure {browserEnvironmentNames.join(', ')}.
        </p>
        <ul className="issue-list">
          {issues.map((issue) => (
            <li key={issue}>{issue}</li>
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
