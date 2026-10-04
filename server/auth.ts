import { normalizeEmail } from '../shared/rules.js'
import { db, must } from './db.js'
import { env } from './env.js'
import { HttpError } from './http.js'

export type Host = Readonly<{ id: string; email: string; isAdmin: boolean }>

const unauthorized = () => new HttpError(401, 'unauthorized', 'Sign in to continue.')

export function bearerToken(request: Request): string | null {
  const [scheme, value, ...rest] = (request.headers.get('authorization') ?? '').trim().split(/\s+/)
  return scheme?.toLowerCase() === 'bearer' && value && rest.length === 0 ? value : null
}

/**
 * Verifies the Supabase access token and the EPPIC profile. Suspension is
 * checked on every request because an already issued access token stays
 * cryptographically valid until it expires.
 */
export async function authenticate(request: Request): Promise<Host> {
  const token = bearerToken(request)
  if (!token) throw unauthorized()

  const { data, error } = await db().auth.getClaims(token)
  const claims = data?.claims
  if (error || !claims?.sub || typeof claims.email !== 'string' || claims.is_anonymous) throw unauthorized()

  const email = normalizeEmail(claims.email)
  const profile = must(await db().from('profiles').select('email').eq('user_id', claims.sub).maybeSingle()) as { email: string } | null
  // Supabase's public Auth API can change a verified email independently of
  // this UI. A changed JWT must not acquire different email-based grants.
  if (profile && profile.email !== email) throw unauthorized()
  // Account creation precedes email delivery; re-check an unregistered user's
  // invitation when the link is used, including revocation since it was sent.
  if (!profile && !env().adminEmails.has(email) && must(await db().rpc('sign_in_eligibility', { p_email: email })) !== 'eligible') {
    throw unauthorized()
  }
  const state = must(
    await db().rpc('touch_profile', { p_user_id: claims.sub, p_email: email }).single(),
  ) as { suspended: boolean; deleted: boolean }
  const isAdmin = env().adminEmails.has(email)
  if ((state.suspended || state.deleted) && !isAdmin) throw new HttpError(403, 'suspended', 'This account is suspended.')

  return { id: claims.sub, email, isAdmin }
}

export function requireAdmin(host: Host): void {
  if (!host.isAdmin) throw new HttpError(403, 'forbidden', 'Administrator access required.')
}

/** Ticketed downloads must still honor account suspension and immutable email identity. */
export async function assertHostActive(host: Host): Promise<void> {
  const profile = must(await db().from('profiles').select('email, suspended_at, deleted_at')
    .eq('user_id', host.id).maybeSingle()) as { email: string; suspended_at: string | null; deleted_at: string | null } | null
  if (!profile || profile.email !== host.email) throw unauthorized()
  if ((profile.suspended_at || profile.deleted_at) && !host.isAdmin) throw new HttpError(403, 'suspended', 'This account is suspended.')
}

/**
 * Sends the passwordless email only when the address may sign in: an existing
 * host, an invitation, a co-host grant, or the admin allowlist. The caller
 * always receives the same generic answer, so eligibility is not disclosed.
 *
 * Public Supabase sign-up stays disabled; eligible newcomers get an account
 * created here first. Email ownership is still proven by the link or code.
 */
export async function requestSignIn(email: string): Promise<void> {
  const eligible =
    env().adminEmails.has(email) ||
    must(await db().rpc('sign_in_eligibility', { p_email: email })) === 'eligible'
  if (!eligible) return

  const created = await db().auth.admin.createUser({ email, email_confirm: true })
  if (created.error && created.error.code !== 'email_exists') throw created.error

  const sent = await db().auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: `${env().appOrigin}/auth/callback` },
  })
  // Rate limits are expected when someone taps "send" twice; stay generic.
  if (sent.error && sent.error.status !== 429) throw sent.error
}
