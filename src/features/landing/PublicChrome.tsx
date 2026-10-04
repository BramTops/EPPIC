import { useSyncExternalStore, type MouseEvent, type ReactNode } from 'react'

import { Link } from '../../app/router'
import { LanguageSwitch, useI18n } from '../../i18n'
import { Icon } from '../../ui/Icon'
import { ThemeToggle } from '../../ui/theme'
import './public.css'

// Header, footer and small browser hooks shared by the landing and legal pages.

const motionQuery = () => matchMedia('(prefers-reduced-motion: reduce)')

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const query = motionQuery()
      query.addEventListener('change', listener)
      return () => query.removeEventListener('change', listener)
    },
    () => motionQuery().matches,
  )
}

export function usePageVisible(): boolean {
  return useSyncExternalStore(
    (listener) => {
      document.addEventListener('visibilitychange', listener)
      return () => document.removeEventListener('visibilitychange', listener)
    },
    () => document.visibilityState === 'visible',
  )
}

/** In-page anchor: scrolls (smoothly unless reduced motion) and moves focus to the target. */
export function scrollToSection(event: MouseEvent<HTMLAnchorElement>, id: string): void {
  const target = document.getElementById(id)
  if (!target || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  target.scrollIntoView({ behavior: motionQuery().matches ? 'auto' : 'smooth', block: 'start' })
  target.focus({ preventScroll: true })
  history.replaceState(history.state, '', `#${id}`)
}

/** Fixed glass bar; translucent with white text while it floats over the landing photo. */
export function SiteHeader({ onPhoto = false }: Readonly<{ onPhoto?: boolean }>) {
  const { t } = useI18n()
  return (
    <header className={`site-bar${onPhoto ? ' on-photo' : ''}`}>
      <Link className="brand" href="/" aria-label="EPPIC">
        <span className="brand-mark" aria-hidden="true">E</span>
        <span className="site-bar-word" aria-hidden="true">EPPIC</span>
      </Link>
      <nav className="site-bar-nav" aria-label={t('landing.navigation')}>
        <LanguageSwitch />
        <ThemeToggle />
        <Link className="site-signin" href="/host/sign-in">
          <Icon name="user" size="sm" />
          <span className="site-signin-label">{t('landing.signIn')}</span>
        </Link>
      </nav>
    </header>
  )
}

export function SiteFooter({ page, children }: Readonly<{ page?: 'privacy' | 'terms'; children?: ReactNode }>) {
  const { t } = useI18n()
  return (
    <footer className="site-footer">
      <p>{t('landing.footer')}</p>
      <nav aria-label={t('legal.navigation')}>
        <Link href="/privacy" aria-current={page === 'privacy' ? 'page' : undefined}>{t('legal.privacy')}</Link>
        <Link href="/terms" aria-current={page === 'terms' ? 'page' : undefined}>{t('legal.terms')}</Link>
        {children}
      </nav>
    </footer>
  )
}
