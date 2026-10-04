import { useEffect, useSyncExternalStore } from 'react'

import { useI18n } from '../i18n'
import { storedTheme, storeTheme } from '../lib/local'
import { Icon } from './Icon'

// Theme follows the OS until the user picks the other one. index.html applies
// the same rule before first paint; keep the two in sync.

export type Theme = 'light' | 'dark'

const listeners = new Set<() => void>()
const lightQuery = () => matchMedia('(prefers-color-scheme: light)')
const systemTheme = (): Theme => (lightQuery().matches ? 'light' : 'dark')
let forced: Theme | null = null

function preferred(): Theme {
  const stored = storedTheme()
  return stored === 'light' || stored === 'dark' ? stored : systemTheme()
}

export const currentTheme = (): Theme => forced ?? preferred()

function apply(): void {
  const theme = currentTheme()
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#edf0f6' : '#1c202c')
  listeners.forEach((listener) => listener())
}

lightQuery().addEventListener('change', apply)
window.addEventListener('storage', (event) => {
  if (event.key === 'eppic.theme') apply()
})

/** Stores only a choice that differs from the OS, so clearing it means "follow the system". */
export function setTheme(theme: Theme): void {
  storeTheme(theme === systemTheme() ? null : theme)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  // Cross-fade the whole page where the View Transitions API exists.
  if (!reduced && 'startViewTransition' in document) document.startViewTransition(apply)
  else apply()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme)
}

/** Pins a theme while the calling page is mounted (the slideshow is always dark). */
export function useForcedTheme(theme: Theme): void {
  useEffect(() => {
    forced = theme
    apply()
    return () => {
      forced = null
      apply()
    }
  }, [theme])
}

export function ThemeToggle() {
  const { t } = useI18n()
  const theme = useTheme()
  return (
    <button
      type="button"
      className="theme-toggle"
      role="switch"
      aria-checked={theme === 'dark'}
      aria-label={t('theme.dark')}
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
    >
      <Icon name="moon" />
      <Icon name="sun" />
    </button>
  )
}
