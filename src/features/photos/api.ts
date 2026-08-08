import { apiRequest } from '../../lib/http'

export type PhotoSummary = Readonly<{
  byteSize: number
  createdAt: string
  height: number
  id: string
  status: 'accepted' | 'pending' | 'rejected'
  updatedAt: string
  width: number
}>

export async function listPhotos(token: string, eventId: string): Promise<readonly PhotoSummary[]> {
  const response = await apiRequest<{ data: { photos: readonly PhotoSummary[] } }>(
    `/api/photos?event_id=${encodeURIComponent(eventId)}`,
    { token },
  )
  return response.data.photos
}
