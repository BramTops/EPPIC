import { normalizeEmail } from '../shared/rules.js'

export const MAIN_ADMIN_EMAIL = 'bramtops@outlook.com'

export type ServerEnv = Readonly<{
  supabaseUrl: string
  supabaseSecretKey: string
  appOrigin: string
  // Manually maintained operator allowlist; there is no UI to change it.
  adminEmails: ReadonlySet<string>
  cronSecret: string | null
  sentryDsn: string | null
  resendApiKey: string | null
  resendFromEmail: string | null
  storageQuotaBytes: number
}>

let cached: ServerEnv | undefined

function origin(name: string, value: string, issues: string[]): string {
  try {
    const url = new URL(value)
    if (url.origin === value.replace(/\/$/, '')) return url.origin
  } catch {
    // Reported below.
  }
  issues.push(`${name} must be an origin without a path`)
  return ''
}

export function env(source: NodeJS.ProcessEnv = process.env): ServerEnv {
  if (cached && source === process.env) return cached

  const issues: string[] = []
  const required = (name: string): string => {
    const value = source[name]?.trim()
    if (!value || /^<.*>$/.test(value) || value.includes('project-ref')) issues.push(`${name} is required`)
    return value ?? ''
  }
  const optional = (name: string): string | null => source[name]?.trim() || null

  const supabaseUrl = origin('SUPABASE_URL', required('SUPABASE_URL'), issues)
  const supabaseSecretKey = required('SUPABASE_SECRET_KEY')
  const appOrigin = origin('VITE_APP_ORIGIN', required('VITE_APP_ORIGIN'), issues)
  if (issues.length > 0) throw new Error(`Invalid server environment: ${issues.join('; ')}`)

  const value: ServerEnv = Object.freeze({
    supabaseUrl,
    supabaseSecretKey,
    appOrigin,
    adminEmails: new Set([
      MAIN_ADMIN_EMAIL,
      ...(optional('ADMIN_EMAILS') ?? '').split(',').map(normalizeEmail).filter(Boolean),
    ]),
    cronSecret: optional('CRON_SECRET'),
    sentryDsn: optional('SENTRY_DSN'),
    resendApiKey: optional('RESEND_API_KEY'),
    resendFromEmail: optional('RESEND_FROM_EMAIL'),
    // Supabase Free includes 1 GB of Storage.
    storageQuotaBytes: Number(optional('STORAGE_QUOTA_BYTES')) || 1024 ** 3,
  })
  if (source === process.env) cached = value
  return value
}
