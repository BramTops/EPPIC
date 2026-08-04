import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import { getServerEnvironment } from './env.ts'

let serverClient: SupabaseClient | undefined

export function getServerSupabaseClient(): SupabaseClient {
  if (!serverClient) {
    const environment = getServerEnvironment()

    serverClient = createClient(environment.supabaseUrl, environment.supabaseSecretKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    })
  }

  return serverClient
}
