type ServerEnvironmentName = 'SUPABASE_SECRET_KEY' | 'SUPABASE_URL' | 'VITE_APP_ORIGIN'
type ServerEnvironmentSource = Partial<Record<ServerEnvironmentName, string>>

export type ServerEnvironment = Readonly<{
  appOrigin: string
  supabaseSecretKey: string
  supabaseUrl: string
}>

function readRequired(
  source: ServerEnvironmentSource,
  name: ServerEnvironmentName,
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

function validateUrl(value: string, name: 'SUPABASE_URL' | 'VITE_APP_ORIGIN'): string | null {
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

export function getServerEnvironment(
  source: ServerEnvironmentSource = process.env,
): ServerEnvironment {
  if (typeof window !== 'undefined') {
    throw new Error('Server-only environment code cannot run in a browser')
  }

  const issues: string[] = []
  const supabaseUrl = readRequired(source, 'SUPABASE_URL', issues)
  const supabaseSecretKey = readRequired(source, 'SUPABASE_SECRET_KEY', issues)
  const appOrigin = readRequired(source, 'VITE_APP_ORIGIN', issues)

  if (supabaseUrl) {
    const issue = validateUrl(supabaseUrl, 'SUPABASE_URL')
    if (issue) issues.push(issue)
  }

  if (appOrigin) {
    const issue = validateUrl(appOrigin, 'VITE_APP_ORIGIN')
    if (issue) issues.push(issue)
  }

  if (issues.length > 0) {
    throw new Error(`Invalid server environment: ${issues.join('; ')}`)
  }

  return Object.freeze({ appOrigin, supabaseSecretKey, supabaseUrl })
}
