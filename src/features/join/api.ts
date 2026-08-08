import { apiRequest } from '../../lib/http'
import { getBrowserSupabaseClient } from '../../lib/supabase'
import type { NormalizedPhoto } from './normalize-photo'

export type JoinEvent = Readonly<{
  moderationMode: 'automatic' | 'manual'
  publicTitle: string | null
  status: 'draft' | 'ended' | 'live'
}>

export type UploadReservation = Readonly<{
  path: string
  photoId: string
  uploadToken: string
}>

export async function resolveJoin(token: string): Promise<JoinEvent> {
  const response = await apiRequest<{ data: { event: JoinEvent } }>('/api/join', {
    body: { action: 'resolve', token },
    method: 'POST',
  })
  return response.data.event
}

export async function reservePhotoUpload(token: string): Promise<UploadReservation> {
  const response = await apiRequest<{ data: { reservation: UploadReservation } }>('/api/uploads', {
    body: { action: 'reserve', token },
    method: 'POST',
  })
  return response.data.reservation
}

export async function uploadReservedPhoto(
  reservation: UploadReservation,
  photo: NormalizedPhoto,
): Promise<void> {
  const { error } = await getBrowserSupabaseClient()
    .storage.from('event-photos')
    .uploadToSignedUrl(reservation.path, reservation.uploadToken, photo.blob, {
      contentType: 'image/webp',
      upsert: false,
    })

  if (error) throw new Error('storage_upload_failed')
}

export async function finalizeReservedPhoto(
  token: string,
  reservation: UploadReservation,
  photo: NormalizedPhoto,
): Promise<'accepted' | 'pending'> {
  const response = await apiRequest<{
    data: { photo: Readonly<{ id: string; status: 'accepted' | 'pending' }> }
  }>('/api/uploads', {
    body: {
      action: 'finalize',
      byteSize: photo.blob.size,
      height: photo.height,
      photoId: reservation.photoId,
      token,
      width: photo.width,
    },
    method: 'POST',
  })

  return response.data.photo.status
}
