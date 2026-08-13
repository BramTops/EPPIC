import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import { getBrowserEnvironment } from '../config/browser-env'

let browserClient: SupabaseClient | undefined

export function getBrowserSupabaseClient(): SupabaseClient {
  if (!browserClient) {
    const environment = getBrowserEnvironment()

    browserClient = createClient(environment.supabaseUrl, environment.supabasePublishableKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
      },
    })
  }

  return browserClient
}
