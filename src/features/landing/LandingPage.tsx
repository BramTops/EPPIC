import { useEffect, useState } from 'react'

import { Link } from '../../app/router'
import { LanguageSwitch, useI18n } from '../../i18n'
import type { MessageKey } from '../../i18n/en'
import { heroPhotos, type HeroPhoto } from './hero-photos'
import './landing.css'

// On small screens, the browser can choose a 720, 1280 or 1920 px WebP.
// The desktop hero is at most about 540 CSS px wide; its AVIF is 1280 px.
const HERO_SIZES = '(max-width: 780px) calc(100vw - 2rem), (max-width: 1180px) 46vw, 540px'
const STEPS = ['host', 'guest', 'show'] as const

function Photo({ photo, first }: Readonly<{ photo: HeroPhoto; first: boolean }>) {
  const { t } = useI18n()
  return (
    <figure className="landing-photo" id="landing-scene-photo">
      <div className="landing-photo-frame" style={{ backgroundImage: `url(${photo.placeholder})` }}>
        <picture key={photo.slug}>
          <source
            media="(min-width: 48rem)"
            type="image/avif"
            srcSet={`/hero/${photo.slug}-1280.avif 1280w`}
            sizes={HERO_SIZES}
          />
          <img
            src={`/hero/${photo.slug}-1280.webp`}
            srcSet={[720, 1280, 1920].map((width) => `/hero/${photo.slug}-${width}.webp ${width}w`).join(', ')}
            sizes={HERO_SIZES}
            width={photo.width}
            height={photo.height}
            alt={t(`landing.alt.${photo.slug}` as MessageKey)}
            loading="eager"
            decoding="async"
            fetchPriority={first ? 'high' : 'auto'}
            style={{ objectPosition: photo.focus }}
          />
        </picture>
        <span className="landing-photo-label">{t(`landing.scene.${photo.slug}` as MessageKey)}</span>
      </div>
      <figcaption>
        <a href={photo.credit.url} target="_blank" rel="noreferrer">
          {t('landing.photoCredit', { name: photo.credit.name })}
        </a>
      </figcaption>
    </figure>
  )
}

export default function LandingPage() {
  const { t } = useI18n()
  const [selected, setSelected] = useState(0)
  const photo = heroPhotos[selected]!

  useEffect(() => {
    document.title = `EPPIC — ${t('landing.title')}`
  }, [t])

  return (
    <div className="app-shell landing-shell">
      <header className="site-header landing-header">
        <Link className="brand" href="/" aria-label="EPPIC">
          <span className="brand-mark" aria-hidden="true">E</span>
          <span>EPPIC</span>
        </Link>
        <nav className="landing-nav" aria-label={t('landing.navigation')}>
          <LanguageSwitch />
          <Link href="/host/sign-in">{t('landing.signIn')}</Link>
        </nav>
      </header>

      <main className="landing-content">
        <section className="landing-main" aria-labelledby="landing-title">
          <div className="hero">
            <p className="eyebrow">{t('landing.eyebrow')}</p>
            <h1 id="landing-title">{t('landing.title')}</h1>
            <p className="lede">{t('landing.lede')}</p>
            <div className="hero-actions">
              <Link className="button-link" href="/host/sign-in">{t('landing.cta')}</Link>
              <p className="landing-beta">{t('landing.beta')}</p>
            </div>
          </div>

          <div className="landing-visual">
            <Photo photo={photo} first={selected === 0} />
            <fieldset className="landing-scenes">
              <legend>{t('landing.scenes')}</legend>
              <div>
                {heroPhotos.map((scene, index) => (
                  <button
                    key={scene.slug}
                    type="button"
                    aria-pressed={selected === index}
                    aria-controls="landing-scene-photo"
                    onClick={() => setSelected(index)}
                  >
                    {t(`landing.scene.${scene.slug}` as MessageKey)}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>
        </section>

        <section className="landing-how" aria-labelledby="landing-how-title">
          <h2 id="landing-how-title">{t('landing.howTitle')}</h2>
          <ol role="list">
            {STEPS.map((step, index) => (
              <li key={step}>
                <span className="landing-step-number" aria-hidden="true">0{index + 1}</span>
                <h3>{t(`landing.step.${step}.title`)}</h3>
                <p>{t(`landing.step.${step}.body`)}</p>
              </li>
            ))}
          </ol>
        </section>

        <aside className="panel landing-note">
          <div>
            <h2>{t('landing.note.title')}</h2>
            <p>{t('landing.note.body')}</p>
          </div>
          <Link className="button-link" href="/host/sign-in">{t('landing.cta')}</Link>
        </aside>
      </main>

      <footer className="landing-footer">
        <p>{t('landing.footer')}</p>
        <nav aria-label={t('legal.navigation')}>
          <Link href="/privacy">{t('legal.privacy')}</Link>
          <Link href="/terms">{t('legal.terms')}</Link>
        </nav>
      </footer>
    </div>
  )
}
