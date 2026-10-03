import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import { env } from './env.js'

let client: SupabaseClient | undefined

/** Server-only client using the secret key. Never import this from src/. */
export function db(): SupabaseClient {
  client ??= createClient(env().supabaseUrl, env().supabaseSecretKey, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
  })
  return client
}

/** Unwraps a Supabase result, rethrowing provider errors for the endpoint logger. */
export function must<T>(result: Readonly<{ data: T; error: unknown }>): T {
  if (result.error) throw result.error
  return result.data
}
