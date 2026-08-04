import { getServerSupabaseClient } from './supabase.js'

export function readBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization')

  if (!header) return null

  const [scheme, token, ...rest] = header.trim().split(/\s+/)
  if (scheme?.toLowerCase() !== 'bearer' || !token || rest.length > 0) return null

  return token
}

export type AuthenticatedHost = Readonly<{
  id: string
}>

export async function authenticateHost(request: Request): Promise<AuthenticatedHost | null> {
  const token = readBearerToken(request)
  if (!token) return null

  const {
    data: { user },
    error,
  } = await getServerSupabaseClient().auth.getUser(token)

  if (error || !user || user.is_anonymous) return null

  return { id: user.id }
}
