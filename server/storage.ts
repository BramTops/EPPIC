import { getServerSupabaseClient } from './supabase.js'

export const PHOTO_BUCKET = 'event-photos'
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024
export const NORMALIZED_PHOTO_TYPE = 'image/webp'
export const PHOTO_READ_URL_TTL_SECONDS = 5 * 60

export class StorageOperationError extends Error {
  readonly code = 'storage_operation_failed'

  constructor() {
    super('A private Storage operation failed')
    this.name = 'StorageOperationError'
  }
}

export async function createSignedPhotoUpload(
  objectPath: string,
): Promise<Readonly<{ path: string; token: string }>> {
  const { data, error } = await getServerSupabaseClient()
    .storage.from(PHOTO_BUCKET)
    .createSignedUploadUrl(objectPath, { upsert: false })

  if (error || !data || data.path !== objectPath) throw new StorageOperationError()
  return { path: data.path, token: data.token }
}

export async function inspectPhotoObject(
  objectPath: string,
): Promise<Readonly<{ byteSize: number; contentType: string }>> {
  const { data, error } = await getServerSupabaseClient().storage.from(PHOTO_BUCKET).info(objectPath)
  if (error || !data) throw new StorageOperationError()

  const byteSize = data.size ?? data.metadata?.size
  const contentType = data.contentType ?? data.metadata?.mimetype
  if (typeof byteSize !== 'number' || typeof contentType !== 'string') {
    throw new StorageOperationError()
  }

  return { byteSize, contentType: contentType.toLowerCase() }
}

export async function createSignedPhotoRead(
  objectPath: string,
): Promise<Readonly<{ expiresAt: string; url: string }>> {
  const { data, error } = await getServerSupabaseClient()
    .storage.from(PHOTO_BUCKET)
    .createSignedUrl(objectPath, PHOTO_READ_URL_TTL_SECONDS)

  if (error || !data?.signedUrl) throw new StorageOperationError()
  return {
    expiresAt: new Date(Date.now() + PHOTO_READ_URL_TTL_SECONDS * 1_000).toISOString(),
    url: data.signedUrl,
  }
}

export async function deletePhotoObject(objectPath: string): Promise<void> {
  const { error } = await getServerSupabaseClient().storage.from(PHOTO_BUCKET).remove([objectPath])
  if (error) throw new StorageOperationError()
}
