import { useEffect } from 'react'

import { LIMITS } from '../../../shared/rules'
import { Link, usePath } from '../../app/router'
import { LanguageSwitch, useI18n } from '../../i18n'
import type { MessageKey } from '../../i18n/en'
import '../landing/landing.css'

// Operator/contact are from the product brief, not deployment account metadata.
const CONTACT = 'bramtops@outlook.com'
const UPDATED = new Date('2026-10-03T12:00:00Z')

const PRIVACY = [
  ['operator', ['body']],
  ['data', ['body', 'attribution']],
  ['photos', ['body', 'files']],
  ['retention', ['body', 'records']],
  ['storage', ['body']],
  ['providers', ['body', 'errors']],
  ['requests', ['body']],
] as const
const TERMS = [
  ['service', ['body']],
  ['content', ['body']],
  ['moderation', ['body']],
  ['retention', ['body']],
  ['availability', ['body']],
] as const

export default function LegalPage() {
  const { t, locale } = useI18n()
  const privacy = usePath() === '/privacy'
  const kind = privacy ? 'privacy' : 'terms'
  const sections = privacy ? PRIVACY : TERMS

  useEffect(() => {
    document.title = `EPPIC — ${t(`legal.${kind}`)}`
  }, [kind, t])

  return (
    <div className="app-shell legal-shell">
      <header className="site-header landing-header">
        <Link className="brand" href="/" aria-label="EPPIC">
          <span className="brand-mark" aria-hidden="true">E</span>
          <span>EPPIC</span>
        </Link>
        <LanguageSwitch />
      </header>

      <main className="legal-main">
        <article>
          <p className="eyebrow">{t(`legal.${kind}`)}</p>
          <h1 className="page-title">{t(`${kind}.title`)}</h1>
          <p className="lede">{t(`${kind}.lede`)}</p>
          <p className="legal-updated">
            {t('legal.updated', { date: new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(UPDATED) })}
          </p>
          <div className="legal-sections">
            {sections.map(([section, paragraphs]) => (
              <section key={section} aria-labelledby={`legal-${section}`}>
                <h2 id={`legal-${section}`}>{t(`${kind}.${section}.title` as MessageKey)}</h2>
                {paragraphs.map((paragraph) => (
                  <p key={paragraph}>{t(`${kind}.${section}.${paragraph}` as MessageKey, { days: LIMITS.retentionDays })}</p>
                ))}
              </section>
            ))}
          </div>
          <aside className="panel legal-contact">
            <p>{t('legal.contactPrompt')}</p>
            <a href={`mailto:${CONTACT}`}>{t('legal.contact')} · {CONTACT}</a>
          </aside>
          <Link className="back-link" href="/">{t('legal.back')}</Link>
        </article>
      </main>

      <footer className="landing-footer">
        <p>EPPIC · Webnetics</p>
        <nav aria-label={t('legal.navigation')}>
          <Link href="/privacy" aria-current={privacy ? 'page' : undefined}>{t('legal.privacy')}</Link>
          <Link href="/terms" aria-current={privacy ? undefined : 'page'}>{t('legal.terms')}</Link>
        </nav>
      </footer>
    </div>
  )
}
