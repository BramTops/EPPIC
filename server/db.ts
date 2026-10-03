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

/** Read an entire collection using stable ID cursors, beyond PostgREST's row cap. */
export async function allRows<T extends { id: string }>(
  page: (after: string | null, limit: number) => PromiseLike<Readonly<{ data: T[] | null; error: unknown }>>,
): Promise<T[]> {
  const rows: T[] = []
  let after: string | null = null
  for (;;) {
    const batch: T[] = must(await page(after, 1000)) ?? []
    rows.push(...batch)
    if (batch.length < 1000) return rows
    const cursor = batch.at(-1)!.id
    if (cursor === after) throw new Error('pagination_did_not_advance')
    after = cursor
  }
}
