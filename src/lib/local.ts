// Small browser-state helpers. Values that must survive storage clearing on
// some browsers (privacy acceptance, guest footprint) use a cookie backed by
// localStorage, as the product brief requires.

function readCookie(name: string): string | null {
  return document.cookie.split('; ').find((entry) => entry.startsWith(`${name}=`))?.slice(name.length + 1) ?? null
}

function writeCookie(name: string, value: string, days: number): void {
  const secure = location.protocol === 'https:' ? '; secure' : ''
  document.cookie = `${name}=${value}; max-age=${days * 86_400}; path=/; samesite=lax${secure}`
}

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Private mode or full storage: the cookie copy still applies.
  }
}

function remembered(name: string, days: number, create: () => string): string {
  const value = readCookie(name) ?? readStored(name) ?? create()
  writeCookie(name, value, days)
  writeStored(name, value)
  return value
}

/** Browser-wide, not event-scoped, and not versioned. */
export const privacyAccepted = () => (readCookie('eppic_privacy') ?? readStored('eppic_privacy')) === '1'
export function acceptPrivacy(): void {
  writeCookie('eppic_privacy', '1', 365)
  writeStored('eppic_privacy', '1')
}

/**
 * Anonymous guest footprint, scoped to one event link so it cannot be used to
 * follow a guest across events.
 */
export function guestId(joinToken: string): string {
  return remembered(`eppic_guest_${joinToken.slice(0, 16)}`, 30, () => crypto.randomUUID())
}

export const storedLanguage = () => readStored('eppic.lang')
export const storeLanguage = (lang: string) => writeStored('eppic.lang', lang)

/** Only a manual choice that differs from the OS setting is stored; see `ui/theme.tsx`. */
export const storedTheme = () => readStored('eppic.theme')
export function storeTheme(theme: string | null): void {
  try {
    if (theme) localStorage.setItem('eppic.theme', theme)
    else localStorage.removeItem('eppic.theme')
  } catch {
    // Private mode or full storage: the choice lasts for this page only.
  }
}
