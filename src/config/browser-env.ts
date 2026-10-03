// Browser-safe configuration. Vite inlines every VITE_* value into the bundle,
// so nothing secret may ever be named VITE_*.
export const browserEnvironmentNames = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_APP_ORIGIN'] as const

export type BrowserEnvironment = Readonly<{
  appOrigin: string
  supabasePublishableKey: string
  supabaseUrl: string
  sentryDsn: string | null
}>

type Source = Partial<Record<string, string>>

export function validateBrowserEnvironment(
  source: Source = import.meta.env,
): Readonly<{ issues: readonly string[]; value?: BrowserEnvironment }> {
  const issues: string[] = []
  const read = (name: (typeof browserEnvironmentNames)[number], origin: boolean): string => {
    const value = source[name]?.trim() ?? ''
    if (!value || /^<.*>$/.test(value) || value.includes('project-ref')) issues.push(`${name} is required`)
    else if (origin && !/^https?:\/\/[^/]+$/.test(value.replace(/\/$/, ''))) issues.push(`${name} must be an origin`)
    return value.replace(/\/$/, '')
  }

  const value = {
    supabaseUrl: read('VITE_SUPABASE_URL', true),
    supabasePublishableKey: read('VITE_SUPABASE_PUBLISHABLE_KEY', false),
    appOrigin: read('VITE_APP_ORIGIN', true),
    sentryDsn: source.VITE_SENTRY_DSN?.trim() || null,
  }
  return issues.length > 0 ? { issues } : { issues, value: Object.freeze(value) }
}

export function getBrowserEnvironment(): BrowserEnvironment {
  const result = validateBrowserEnvironment()
  if (!result.value) throw new Error(`Invalid browser environment: ${result.issues.join('; ')}`)
  return result.value
}
