import { apiRequest } from '../../lib/http'

export type ShowEvent = Readonly<{
  publicTitle: string | null
  status: 'draft' | 'ended' | 'live'
}>

export type ShowPhoto = Readonly<{
  id: string
  readUrl?: string
  readUrlExpiresAt?: string
}>

export type CachedRead = Readonly<{
  expiresAt: string
  id: string
}>

export type ShowSnapshot = Readonly<{
  event: ShowEvent
  photos: readonly ShowPhoto[]
}>

export async function getShowSnapshot(
  token: string,
  cachedReads: readonly CachedRead[],
): Promise<ShowSnapshot> {
  const response = await apiRequest<{ data: ShowSnapshot }>('/api/show', {
    body: { action: 'snapshot', cachedReads, token },
    method: 'POST',
  })
  return response.data
}
