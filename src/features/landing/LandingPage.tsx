import { useEffect, useRef, useState, type CSSProperties, type FocusEvent } from 'react'

import { LIMITS } from '../../../shared/rules'
import { Link } from '../../app/router'
import { useI18n } from '../../i18n'
import type { MessageKey } from '../../i18n/en'
import { Donut } from '../../ui/Donut'
import { Icon, type IconName } from '../../ui/Icon'
import { heroPhotos, heroScenes, type HeroPhoto } from './hero-photos'
import { scrollToSection, SiteFooter, SiteHeader, usePageVisible, useReducedMotion } from './PublicChrome'
import './landing.css'

// The hero is full-bleed: phones pick a 720, 1280 or 1672 px WebP; from 48rem
// up the browser gets the 1280 px AVIF.
const HERO_SIZES = '(min-width: 900px) calc(100vw - 28px), 100vw'
const SCENE_MS = 7000
const HERO_WIDTHS = [720, 1280, 1672]
const STEPS: readonly [step: 'host' | 'guest' | 'show', icon: IconName, tone: string][] = [
  ['host', 'screen', 'coral'],
  ['guest', 'qr', 'violet'],
  ['show', 'sparkle', 'cyan'],
]
// The retention ring is illustrative: time is running out, not a measured share.
const RING_SHARE = 72

const thumb = (photo: HeroPhoto) => `/hero/${photo.slug}-720.webp`

/** Renders `text` with its first occurrence of `strong` emphasised. */
function Emphasis({ text, strong, className }: Readonly<{ text: string; strong: string; className?: string }>) {
  const at = text.indexOf(strong)
  if (at < 0) return text
  return (
    <>
      {text.slice(0, at)}
      <strong className={className}>{strong}</strong>
      {text.slice(at + strong.length)}
    </>
  )
}

function HeroLayer({ photo, active, first }: Readonly<{ photo: HeroPhoto; active: boolean; first: boolean }>) {
  const { t } = useI18n()
  return (
    <div
      className={`hero-layer${active ? ' is-active' : ''}`}
      style={{ backgroundImage: `url(${photo.placeholder})` }}
      aria-hidden={!active}
    >
      <picture>
        <source media="(min-width: 48rem)" type="image/avif" srcSet={`/hero/${photo.slug}-1280.avif 1280w`} sizes={HERO_SIZES} />
        <img
          src={`/hero/${photo.slug}-1280.webp`}
          srcSet={HERO_WIDTHS.map((width) => `/hero/${photo.slug}-${width}.webp ${width}w`).join(', ')}
          sizes={HERO_SIZES}
          width={photo.width}
          height={photo.height}
          alt={active ? t(`landing.alt.${photo.scene}` as MessageKey) : ''}
          loading="eager"
          decoding="async"
          fetchPriority={first ? 'high' : 'low'}
          style={{ objectPosition: photo.focus }}
        />
      </picture>
    </div>
  )
}

/** Decorative desktop preview of a live event. */
function FloatCard({ selected }: Readonly<{ selected: number }>) {
  const { t } = useI18n()
  const photos = [0, 1, 2].map((offset) => heroPhotos[(selected + offset) % heroPhotos.length]!)
  return (
    <div className="float-card" aria-hidden="true">
      <div className="float-card-row">
        <span className="float-card-live"><span className="dot dot--pulse" />{t('landing.card.live')}</span>
        <span>{t('landing.card.event')} · {t('landing.card.count', { count: 248 })}</span>
      </div>
      <div className="float-card-thumbs">
        {photos.map((photo) => (
          <img key={photo.slug} src={thumb(photo)} alt="" loading="lazy" decoding="async" style={{ objectPosition: photo.focus }} />
        ))}
      </div>
      <div className="float-card-toast">
        <Icon name="sparkle" size="sm" />
        {t('landing.card.toast')}
        <span className="float-card-chip">{t('landing.card.onScreen')}</span>
      </div>
    </div>
  )
}

export default function LandingPage() {
  const { t } = useI18n()
  const reduced = useReducedMotion()
  const visible = usePageVisible()
  const hero = useRef<HTMLElement>(null)
  const sceneRow = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState(0)
  const [seen, setSeen] = useState<readonly number[]>([0])
  const [overHero, setOverHero] = useState(true)
  const [playing, setPlaying] = useState(true)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const photo = heroPhotos[selected]!
  const sceneIndex = heroScenes.indexOf(photo.scene)
  const autoplay = playing && !reduced
  const running = autoplay && visible && !hovered && !focused
  const next = (selected + 1) % heroPhotos.length

  useEffect(() => {
    document.title = `EPPIC — ${t('landing.title')}`
  }, [t])

  // The header stays translucent while it floats over the hero photo.
  useEffect(() => {
    const element = hero.current
    if (!element) return
    const observer = new IntersectionObserver(([entry]) => setOverHero(entry?.isIntersecting ?? false), {
      rootMargin: '-88px 0px 0px 0px',
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Below-the-fold blocks rise in as they scroll into view.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add('is-revealed')
          observer.unobserve(entry.target)
        }
      },
      { rootMargin: '0px 0px -8% 0px' },
    )
    document.querySelectorAll('[data-reveal]').forEach((element) => observer.observe(element))
    return () => observer.disconnect()
  }, [])

  // Keep the active scene chip in view inside the horizontally scrolling row.
  useEffect(() => {
    const row = sceneRow.current
    const chip = row?.children[sceneIndex] as HTMLElement | undefined
    if (!row || !chip) return
    const inset = parseFloat(getComputedStyle(row).paddingLeft) || 0
    const outside = chip.offsetLeft < row.scrollLeft + inset || chip.offsetLeft + chip.offsetWidth > row.scrollLeft + row.clientWidth - inset
    if (outside) row.scrollTo({ left: chip.offsetLeft - inset, behavior: reduced ? 'auto' : 'smooth' })
  }, [sceneIndex, reduced])

  function select(index: number) {
    setSelected(index)
    setSeen((current) => (current.includes(index) ? current : [...current, index]))
  }

  function blur(event: FocusEvent<HTMLElement>) {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
  }

  // Layers mount once visited; during autoplay the next scene preloads for a clean crossfade.
  const mounted = new Set(autoplay ? [...seen, next] : seen)

  return (
    <div className="public-page landing">
      <SiteHeader onPhoto={overHero} />

      <main>
        <section
          ref={hero}
          className="hero"
          aria-labelledby="landing-title"
          onFocus={() => setFocused(true)}
          onBlur={blur}
        >
          <div className="hero-media" id="landing-scene-photo">
            {heroPhotos.map((scene, index) =>
              mounted.has(index) ? <HeroLayer key={scene.slug} photo={scene} active={index === selected} first={index === 0} /> : null,
            )}
          </div>

          <div className="hero-content">
            <div className="hero-text">
              <p className="live-pill rise" style={{ '--i': 1 } as CSSProperties}>
                <span className="live-pill-faces" aria-hidden="true">
                  {heroPhotos.slice(1, 4).map((face) => (
                    <img key={face.slug} src={thumb(face)} alt="" decoding="async" fetchPriority="low" style={{ objectPosition: face.focus }} />
                  ))}
                </span>
                {t('landing.eyebrow')}
              </p>
              <h1 id="landing-title" className="hero-title rise" style={{ '--i': 2 } as CSSProperties}>
                <Emphasis text={t('landing.title')} strong="EPPIC." className="gradient-text" />
              </h1>
              <p className="lede rise" style={{ '--i': 3 } as CSSProperties}>{t('landing.lede')}</p>
              <div className="hero-actions rise" style={{ '--i': 4 } as CSSProperties}>
                <Link className="btn btn--primary sheen" href="/host/sign-in">
                  {t('landing.cta')}
                  <Icon name="arrow" size="sm" />
                </Link>
                <a className="btn btn--glass" href="#landing-how" onClick={(event) => scrollToSection(event, 'landing-how')}>
                  <Icon name="chevron" size="sm" className="hero-down" />
                  {t('landing.howEyebrow')}
                </a>
              </div>
              <p className="hero-beta rise" style={{ '--i': 5 } as CSSProperties}>
                <Icon name="lock" size="sm" />
                {t('landing.beta')}
              </p>
            </div>

            <FloatCard selected={selected} />

            <div
              className="hero-scenes rise"
              style={{ '--i': 6 } as CSSProperties}
              onPointerEnter={(event) => setHovered(event.pointerType === 'mouse')}
              onPointerLeave={() => setHovered(false)}
            >
              <div ref={sceneRow} className="scene-row" role="group" aria-label={t('landing.scenes')}>
                {heroScenes.map((scene) => (
                  <button
                    key={scene}
                    type="button"
                    aria-pressed={photo.scene === scene}
                    aria-controls="landing-scene-photo"
                    onClick={() => select(heroPhotos.findIndex((candidate) => candidate.scene === scene))}
                  >
                    {t(`landing.scene.${scene}` as MessageKey)}
                  </button>
                ))}
              </div>
              <div className="scene-bar">
                <div className="scene-progress" aria-hidden="true">
                  {heroPhotos.map((scene, index) => (
                    <span key={scene.slug} className={index < selected ? 'is-done' : index === selected ? 'is-now' : undefined}>
                      {index === selected && !reduced ? (
                        <i
                          key={selected}
                          style={{ animationDuration: `${SCENE_MS}ms`, animationPlayState: running ? 'running' : 'paused' }}
                          onAnimationEnd={() => select(next)}
                        />
                      ) : null}
                    </span>
                  ))}
                </div>
                {reduced ? null : (
                  <button
                    type="button"
                    className="scene-toggle"
                    aria-label={t(playing ? 'landing.pause' : 'landing.play')}
                    onClick={() => setPlaying((current) => !current)}
                  >
                    <Icon name={playing ? 'pause' : 'play'} size="sm" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        <section id="landing-how" className="landing-section" aria-labelledby="landing-how-title" tabIndex={-1}>
          <div className="section-head" data-reveal>
            <p className="eyebrow">{t('landing.howEyebrow')}</p>
            <h2 id="landing-how-title">
              <Emphasis text={t('landing.howTitle')} strong={t('landing.howTitleStrong')} />
            </h2>
          </div>
          <ol className="steps" role="list">
            {STEPS.map(([step, icon, tone], index) => (
              <li key={step} className={`tile tile--${tone} step`} data-reveal style={{ '--i': index } as CSSProperties}>
                <span className="orb"><Icon name={icon} size="lg" /></span>
                <span className="step-number" aria-hidden="true">0{index + 1}</span>
                <h3>{t(`landing.step.${step}.title`)}</h3>
                <p>{t(`landing.step.${step}.body`)}</p>
              </li>
            ))}
          </ol>

          <aside className="card landing-note" data-reveal aria-labelledby="landing-note-title">
            <Donut value={RING_SHARE} size={104} stroke={11} surface label={t('landing.note.label', { days: LIMITS.retentionDays })}>
              <span className="num">{LIMITS.retentionDays}</span>
              <small>{t('landing.note.days')}</small>
            </Donut>
            <div>
              <h2 id="landing-note-title">{t('landing.note.title')}</h2>
              <p>{t('landing.note.body')}</p>
            </div>
            <Link className="btn btn--primary" href="/host/sign-in">{t('landing.cta')}</Link>
          </aside>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
