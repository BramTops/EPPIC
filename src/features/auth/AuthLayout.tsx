import type { ReactNode } from 'react'

import { Link } from '../../app/router'
import { LanguageSwitch, useI18n } from '../../i18n'
import { Icon } from '../../ui/Icon'
import { ThemeToggle } from '../../ui/theme'
import './auth.css'

/**
 * Full-height frame for the sign-in and callback pages: a drifting brand-gradient
 * backdrop, a top bar with the switches and one centred glass card.
 */
export function AuthLayout({ children, labelledBy }: Readonly<{ children: ReactNode; labelledBy?: string }>) {
  const { t } = useI18n()
  return (
    <div className="auth-page">
      <div className="auth-backdrop" aria-hidden="true">
        <span className="auth-blob auth-blob--coral" />
        <span className="auth-blob auth-blob--violet" />
        <span className="auth-blob auth-blob--cyan" />
      </div>
      <header className="auth-top">
        <Link className="brand" href="/" aria-label={t('common.backHome')}>
          <span className="brand-mark" aria-hidden="true">E</span>
          EPPIC
        </Link>
        <div className="auth-switches">
          <LanguageSwitch />
          <ThemeToggle />
        </div>
      </header>
      <main className="auth-main">
        <section className="auth-card glass rise" aria-labelledby={labelledBy}>
          {children}
        </section>
        <Link className="back-link auth-home" href="/">
          <Icon name="back" size="sm" />
          {t('common.backHome')}
        </Link>
      </main>
    </div>
  )
}
