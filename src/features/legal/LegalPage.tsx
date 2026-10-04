import { useEffect, useState, type CSSProperties } from 'react'

import { LIMITS } from '../../../shared/rules'
import { Link, usePath } from '../../app/router'
import { useI18n } from '../../i18n'
import type { MessageKey } from '../../i18n/en'
import { Icon } from '../../ui/Icon'
import { scrollToSection, SiteFooter, SiteHeader } from '../landing/PublicChrome'
import './legal.css'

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
  const [active, setActive] = useState<string>(sections[0][0])

  useEffect(() => {
    document.title = `EPPIC — ${t(`legal.${kind}`)}`
  }, [kind, t])

  // Highlight the table-of-contents entry for the section being read.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id.replace(/^legal-/, ''))
      },
      { rootMargin: '-20% 0px -70% 0px' },
    )
    sections.forEach(([section]) => {
      const element = document.getElementById(`legal-${section}`)
      if (element) observer.observe(element)
    })
    return () => observer.disconnect()
  }, [sections])

  return (
    <div className="public-page legal">
      <SiteHeader />

      <main className="legal-main">
        <header className="legal-intro">
          <p className="legal-kind rise">
            <Icon name={privacy ? 'shield' : 'edit'} size="sm" />
            {t(`legal.${kind}`)}
          </p>
          <h1 className="page-title rise" style={{ '--i': 1 } as CSSProperties}>{t(`${kind}.title`)}</h1>
          <p className="lede rise" style={{ '--i': 2 } as CSSProperties}>{t(`${kind}.lede`)}</p>
          <p className="legal-updated rise" style={{ '--i': 3 } as CSSProperties}>
            <Icon name="clock" size="sm" />
            {t('legal.updated', { date: new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(UPDATED) })}
          </p>
        </header>

        <div className="legal-layout">
          <nav className="legal-toc rise" style={{ '--i': 4 } as CSSProperties} aria-labelledby="legal-toc-title">
            <p id="legal-toc-title" className="eyebrow">{t('legal.toc')}</p>
            <ol role="list">
              {sections.map(([section]) => (
                <li key={section}>
                  <a
                    href={`#legal-${section}`}
                    aria-current={active === section ? 'location' : undefined}
                    onClick={(event) => scrollToSection(event, `legal-${section}`)}
                  >
                    {t(`${kind}.${section}.title` as MessageKey)}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <article className="legal-article rise" style={{ '--i': 5 } as CSSProperties}>
            {sections.map(([section, paragraphs], index) => (
              <section key={section} id={`legal-${section}`} tabIndex={-1} aria-labelledby={`legal-${section}-title`}>
                <span className="legal-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <h2 id={`legal-${section}-title`}>{t(`${kind}.${section}.title` as MessageKey)}</h2>
                {paragraphs.map((paragraph) => (
                  <p key={paragraph}>{t(`${kind}.${section}.${paragraph}` as MessageKey, { days: LIMITS.retentionDays })}</p>
                ))}
              </section>
            ))}

            <aside className="card legal-contact" aria-labelledby="legal-contact-title">
              <span className="tile tile--violet legal-contact-icon" aria-hidden="true"><Icon name="mail" /></span>
              <div>
                <p id="legal-contact-title" className="legal-contact-prompt">{t('legal.contactPrompt')}</p>
                <p className="legal-contact-address">{CONTACT}</p>
              </div>
              <a className="btn btn--primary" href={`mailto:${CONTACT}`}>{t('legal.contact')}</a>
            </aside>

            <Link className="back-link" href="/">
              <Icon name="back" size="sm" />
              {t('legal.back')}
            </Link>
          </article>
        </div>
      </main>

      <SiteFooter page={kind} />
    </div>
  )
}
