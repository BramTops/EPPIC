export const browserEnvironmentNames = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
  'VITE_APP_ORIGIN',
] as const

type BrowserEnvironmentName = (typeof browserEnvironmentNames)[number]
type BrowserEnvironmentSource = Partial<Record<BrowserEnvironmentName, string>>

export type BrowserEnvironment = Readonly<{
  appOrigin: string
  supabasePublishableKey: string
  supabaseUrl: string
}>

export type BrowserEnvironmentValidation = Readonly<{
  issues: readonly string[]
  value?: BrowserEnvironment
}>

function readRequired(
  source: BrowserEnvironmentSource,
  name: BrowserEnvironmentName,
  issues: string[],
): string {
  const value = source[name]?.trim()

  if (!value) {
    issues.push(`${name} is required`)
    return ''
  }

  if (/^<[^>]+>$/.test(value) || value.includes('project-ref')) {
    issues.push(`${name} still contains an example placeholder`)
    return ''
  }

  return value
}

function validateHttpOrigin(value: string, name: BrowserEnvironmentName): string | null {
  try {
    const url = new URL(value)

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return `${name} must use http or https`
    }

    if (url.origin !== value.replace(/\/$/, '') || url.pathname !== '/') {
      return `${name} must contain an origin without a path, query, or fragment`
    }
  } catch {
    return `${name} must be a valid URL`
  }

  return null
}

export function validateBrowserEnvironment(
  source: BrowserEnvironmentSource = import.meta.env,
): BrowserEnvironmentValidation {
  const issues: string[] = []
  const supabaseUrl = readRequired(source, 'VITE_SUPABASE_URL', issues)
  const supabasePublishableKey = readRequired(source, 'VITE_SUPABASE_PUBLISHABLE_KEY', issues)
  const appOrigin = readRequired(source, 'VITE_APP_ORIGIN', issues)

  if (supabaseUrl) {
    const issue = validateHttpOrigin(supabaseUrl, 'VITE_SUPABASE_URL')
    if (issue) issues.push(issue)
  }

  if (appOrigin) {
    const issue = validateHttpOrigin(appOrigin, 'VITE_APP_ORIGIN')
    if (issue) issues.push(issue)
  }

  if (issues.length > 0) {
    return { issues }
  }

  return {
    issues,
    value: Object.freeze({ appOrigin, supabasePublishableKey, supabaseUrl }),
  }
}

export function getBrowserEnvironment(): BrowserEnvironment {
  const result = validateBrowserEnvironment()

  if (!result.value) {
    throw new Error(`Invalid browser environment: ${result.issues.join('; ')}`)
  }

  return result.value
}
