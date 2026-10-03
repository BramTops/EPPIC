import { getBrowserEnvironment } from '../config/browser-env'
import { api, ApiError, type UploadTarget } from './api'
import type { NormalizedPhoto } from './image'

// Reserve → direct upload of both WebP files to private Storage → finalize.
// Transport retries reuse the same submission id, so a flaky connection can
// never create a duplicate photo or count twice toward a guest's allowance.

const RETRY_DELAYS_MS = [1_000, 3_000]
const TRANSFER_TIMEOUT_MS = 120_000

const transient = (error: unknown) =>
  !(error instanceof ApiError) || error.code === 'network_error' || error.status >= 500

async function withRetry<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    signal?.throwIfAborted()
    try {
      return await task()
    } catch (error) {
      signal?.throwIfAborted()
      if (attempt >= RETRY_DELAYS_MS.length || !transient(error)) throw error
      await new Promise<void>((resolve, reject) => {
        const abort = () => { clearTimeout(timer); reject(signal?.reason) }
        const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve() }, RETRY_DELAYS_MS[attempt])
        signal?.addEventListener('abort', abort, { once: true })
      })
    }
  }
}

/** XHR rather than fetch because only XHR reports upload byte progress. */
function put(url: string, blob: Blob, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    const xhr = new XMLHttpRequest()
    const form = new FormData()
    form.append('cacheControl', '3600')
    form.append('', blob)
    xhr.open('PUT', url)
    xhr.timeout = TRANSFER_TIMEOUT_MS
    xhr.setRequestHeader('x-upsert', 'false')
    xhr.setRequestHeader('apikey', getBrowserEnvironment().supabasePublishableKey)
    const abort = () => xhr.abort()
    const finish = (error?: unknown) => {
      signal?.removeEventListener('abort', abort)
      if (error) reject(error)
      else resolve()
    }
    xhr.upload.onprogress = (event) => event.lengthComputable && event.total > 0 && onProgress?.(Math.min(1, event.loaded / event.total))
    xhr.onload = () => {
      // A retry after an unacknowledged success finds the object already there.
      if ((xhr.status >= 200 && xhr.status < 300) || ([400, 409].includes(xhr.status) && /Duplicate|already exists/i.test(xhr.responseText))) finish()
      else finish(new ApiError(xhr.status, xhr.status >= 500 ? 'upload_failed' : 'invalid_photo', 'Upload failed.'))
    }
    xhr.onerror = xhr.ontimeout = () => finish(new ApiError(0, 'network_error', 'Network error.'))
    xhr.onabort = () => finish(signal?.reason ?? new ApiError(0, 'network_error', 'Upload aborted.'))
    signal?.addEventListener('abort', abort, { once: true })
    try {
      xhr.send(form)
    } catch (error) {
      finish(error)
    }
  })
}

export type UploadPhase = 'uploading' | 'finalizing'

export async function uploadPhoto(
  target: UploadTarget,
  photo: NormalizedPhoto,
  onProgress: (phase: UploadPhase, fraction: number) => void,
  signal?: AbortSignal,
): Promise<Readonly<{ photoId: string; status: 'pending' | 'accepted' }>> {
  const submissionId = crypto.randomUUID()
  const reservation = await withRetry(() => api.uploads.reserve(target, submissionId, signal), signal)
  try {
    if (reservation.uploadUrl && reservation.thumbUploadUrl) {
      onProgress('uploading', 0)
      await withRetry(() => put(reservation.thumbUploadUrl!, photo.thumb, undefined, signal), signal)
      let progress = 0
      await withRetry(() => put(reservation.uploadUrl!, photo.full, (fraction) => {
        progress = Math.max(progress, fraction)
        onProgress('uploading', progress)
      }, signal), signal)
    }
    onProgress('finalizing', 1)
    const { status } = await withRetry(() => api.uploads.finalize(target, reservation.photoId, photo.phash, signal), signal)
    return { photoId: reservation.photoId, status }
  } catch (error) {
    // Release the guest's in-flight slot; the attempt still counts.
    await api.uploads.abandon(target, reservation.photoId).catch(() => undefined)
    throw error
  }
}
