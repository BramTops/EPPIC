const expectedOrigin = 'https://eppic.webnetics.nl'
const browserSupabaseUrl = process.env.VITE_SUPABASE_URL
const serverSupabaseUrl = process.env.SUPABASE_URL
const browserPublishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
const serverSecretKey = process.env.SUPABASE_SECRET_KEY

const missing = [
  ['VITE_APP_ORIGIN', process.env.VITE_APP_ORIGIN],
  ['VITE_SUPABASE_URL', browserSupabaseUrl],
  ['VITE_SUPABASE_PUBLISHABLE_KEY', browserPublishableKey],
  ['SUPABASE_URL', serverSupabaseUrl],
  ['SUPABASE_SECRET_KEY', serverSecretKey],
  ['RESEND_API_KEY', process.env.RESEND_API_KEY],
  ['RESEND_FROM_EMAIL', process.env.RESEND_FROM_EMAIL],
  ['ADMIN_EMAILS', process.env.ADMIN_EMAILS],
].filter(([, value]) => !value || value === '[SENSITIVE]')

if (missing.length > 0) {
  throw new Error(`Missing production environment values: ${missing.map(([name]) => name).join(', ')}`)
}

if (process.env.ADMIN_EMAILS && !process.env.ADMIN_EMAILS.toLowerCase().includes('bramtops@outlook.com')) {
  throw new Error('ADMIN_EMAILS must include bramtops@outlook.com')
}

if (process.env.VITE_APP_ORIGIN !== expectedOrigin) {
  throw new Error(`VITE_APP_ORIGIN must be ${expectedOrigin} in the production scope`)}

if (browserSupabaseUrl !== serverSupabaseUrl) {
  throw new Error('Browser and server Supabase URLs must target the same project')
}

for (const forbiddenBrowserSecret of ['VITE_SUPABASE_SECRET_KEY', 'VITE_SUPABASE_SERVICE_ROLE_KEY', 'VITE_RESEND_API_KEY']) {
  if (process.env[forbiddenBrowserSecret]) {
    throw new Error(`${forbiddenBrowserSecret} must never be configured`)
  }
}

console.log('Production environment values are present, aligned, and scoped without printing secrets.')
