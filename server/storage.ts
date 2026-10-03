import { db } from './db.js'
import { HttpError } from './http.js'

const BUCKET = 'event-photos'
export const READ_URL_TTL_SECONDS = 60 * 60

const bucket = () => db().storage.from(BUCKET)
const storageFailed = () => new HttpError(502, 'upload_failed', 'Photo storage is unavailable. Try again.')

// Paths are derived from server-generated ids, never chosen by a client.
export const photoPath = (eventId: string, photoId: string) => `events/${eventId}/${photoId}.webp`
export const thumbPath = (eventId: string, photoId: string) => `events/${eventId}/${photoId}.thumb.webp`

/** Signed upload URL without upsert: an issued path can be written once. */
export async function signUpload(path: string): Promise<string> {
  const { data, error } = await bucket().createSignedUploadUrl(path, { upsert: false })
  if (error || !data) throw storageFailed()
  return data.signedUrl
}

/** Signs many reads in one Storage request; returns null for missing objects. */
export async function signReads(paths: readonly string[]): Promise<(string | null)[]> {
  const urls: (string | null)[] = []
  for (let index = 0; index < paths.length; index += 500) {
    const { data, error } = await bucket().createSignedUrls(paths.slice(index, index + 500), READ_URL_TTL_SECONDS)
    if (error || !data) throw storageFailed()
    urls.push(...data.map((entry) => (entry.error || !entry.signedUrl ? null : entry.signedUrl)))
  }
  return urls
}

export async function download(path: string): Promise<Uint8Array | null> {
  const { data, error } = await bucket().download(path)
  if (error || !data) return null
  return new Uint8Array(await data.arrayBuffer())
}

export async function remove(paths: readonly string[]): Promise<void> {
  for (let index = 0; index < paths.length; index += 100) {
    const { error } = await bucket().remove(paths.slice(index, index + 100))
    if (error) throw error
  }
}

/** Removes every object under one event prefix (events/<id>/). */
export async function removeEventObjects(eventId: string): Promise<void> {
  for (;;) {
    const { data, error } = await bucket().list(`events/${eventId}`, { limit: 1000 })
    if (error) throw error
    if (!data || data.length === 0) return
    await remove(data.map((object) => `events/${eventId}/${object.name}`))
  }
}
