import type { Session } from '@supabase/supabase-js'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import { getBrowserSupabaseClient } from '../../lib/supabase'

type AuthContextValue = Readonly<{
  loading: boolean
  session: Session | null
  signOut: () => Promise<void>
}>

const AuthContext = createContext<AuthContextValue | null>(null)

export default function AuthProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const { data } = getBrowserSupabaseClient().auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      loading,
      session,
      signOut: async () => {
        const { error } = await getBrowserSupabaseClient().auth.signOut()
        if (error) throw error
      },
    }),
    [loading, session],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
