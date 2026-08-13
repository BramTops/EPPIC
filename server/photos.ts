import { randomUUID } from 'node:crypto'

import type { JoinEvent } from './events.js'
import { getServerDataClient } from './data.js'
import {
  createSignedPhotoRead,
  inspectPhotoObject,
  MAX_PHOTO_BYTES,
  NORMALIZED_PHOTO_TYPE,
} from './storage.js'

export type FinalizedPhotoStatus = 'accepted' | 'pending'
export type PhotoStatus = FinalizedPhotoStatus | 'deleted' | 'rejected' | 'reserved'

type PhotoRow = Readonly<{
  byte_size: number | null
  created_at: string
  deleted_at: string | null
  event_id: string
  height: number | null
  id: string
  object_path: string
  status: PhotoStatus
  updated_at: string
  width: number | null
}>

export type PhotoSummary = Readonly<{
  byteSize: number
  createdAt: string
  height: number
  id: string
  status: Exclude<PhotoStatus, 'deleted' | 'reserved'>
  updatedAt: string
  width: number
}>

export type ModerationPhoto = PhotoSummary &
  Readonly<{
    readUrl: string
    readUrlExpiresAt: string
  }>

export type AcceptedPhotoPath = Readonly<{
  id: string
  objectPath: string
}>

export type ModerationAction = 'accept' | 'delete' | 'reject'

export type ModerationResult =
  | Readonly<{ outcome: 'conflict' }>
  | Readonly<{ outcome: 'not_found' }>
  | Readonly<{
      objectPath: string | null
      outcome: 'completed' | 'updated'
      photo: Readonly<{ id: string; status: Exclude<PhotoStatus, 'reserved'> }>
    }>

export type PhotoReservation = Readonly<{
  id: string
  objectPath: string
}>

export type FinalizeFields = Readonly<{
  byteSize: number
  height: number
  width: number
}>

export type FinalizeResult =
  | Readonly<{ outcome: 'conflict' | 'event_not_live' | 'invalid_photo' | 'not_found' }>
  | Readonly<{ outcome: 'finalized'; photo: Readonly<{ id: string; status: FinalizedPhotoStatus }> }>

const PHOTO_COLUMNS =
  'id, event_id, object_path, status, width, height, byte_size, created_at, updated_at, deleted_at'

function matchingFinalization(row: PhotoRow, fields: FinalizeFields): boolean {
  return (
    row.width === fields.width &&
    row.height === fields.height &&
    row.byte_size === fields.byteSize
  )
}

function finalizedResult(id: string, status: FinalizedPhotoStatus): FinalizeResult {
  return {
    outcome: 'finalized',
    photo: { id, status },
  }
}

async function findEventPhoto(eventId: string, photoId: string): Promise<PhotoRow | null> {
  const { data, error } = await getServerDataClient()
    .from('photos')
    .select(PHOTO_COLUMNS)
    .eq('id', photoId)
    .eq('event_id', eventId)
    .maybeSingle()

  if (error) throw error
  return data as PhotoRow | null
}

export async function reservePhoto(eventId: string): Promise<PhotoReservation> {
  const id = randomUUID()
  const objectPath = `events/${eventId}/${id}.webp`
  const { error } = await getServerDataClient().from('photos').insert({
    event_id: eventId,
    id,
    object_path: objectPath,
  })

  if (error) throw error
  return { id, objectPath }
}

export async function finalizePhoto(
  event: JoinEvent,
  photoId: string,
  fields: FinalizeFields,
): Promise<FinalizeResult> {
  const current = await findEventPhoto(event.id, photoId)
  if (!current) return { outcome: 'not_found' }

  if (current.status === 'accepted' || current.status === 'pending') {
    return matchingFinalization(current, fields)
      ? finalizedResult(current.id, current.status)
      : { outcome: 'conflict' }
  }

  if (current.status !== 'reserved') return { outcome: 'conflict' }
  if (event.status !== 'live') return { outcome: 'event_not_live' }

  const inspected = await inspectPhotoObject(current.object_path)
  if (
    inspected.byteSize !== fields.byteSize ||
    inspected.byteSize < 1 ||
    inspected.byteSize > MAX_PHOTO_BYTES ||
    inspected.contentType !== NORMALIZED_PHOTO_TYPE
  ) {
    return { outcome: 'invalid_photo' }
  }

  const { data, error } = await getServerDataClient()
    .rpc('finalize_photo_reservation', {
      p_byte_size: inspected.byteSize,
      p_event_id: event.id,
      p_height: fields.height,
      p_photo_id: current.id,
      p_width: fields.width,
    })

  if (error) throw error
  const finalized = (
    data as readonly { photo_id: string; photo_status: FinalizedPhotoStatus }[] | null
  )?.[0]
  if (finalized) {
    return finalizedResult(finalized.photo_id, finalized.photo_status)
  }

  const concurrent = await findEventPhoto(event.id, photoId)
  if (
    concurrent &&
    (concurrent.status === 'accepted' || concurrent.status === 'pending') &&
    matchingFinalization(concurrent, fields)
  ) {
    return finalizedResult(concurrent.id, concurrent.status)
  }

  if (concurrent?.status === 'reserved') return { outcome: 'event_not_live' }
  return { outcome: concurrent ? 'conflict' : 'not_found' }
}

export async function listFinalizedEventPhotos(eventId: string): Promise<readonly PhotoSummary[]> {
  const { data, error } = await getServerDataClient()
    .from('photos')
    .select(PHOTO_COLUMNS)
    .eq('event_id', eventId)
    .in('status', ['pending', 'accepted', 'rejected'])
    .order('created_at', { ascending: false })

  if (error) throw error

  return ((data ?? []) as PhotoRow[]).map((row) => ({
    byteSize: row.byte_size as number,
    createdAt: row.created_at,
    height: row.height as number,
    id: row.id,
    status: row.status as PhotoSummary['status'],
    updatedAt: row.updated_at,
    width: row.width as number,
  }))
}

function toSummary(row: PhotoRow): PhotoSummary {
  return {
    byteSize: row.byte_size as number,
    createdAt: row.created_at,
    height: row.height as number,
    id: row.id,
    status: row.status as PhotoSummary['status'],
    updatedAt: row.updated_at,
    width: row.width as number,
  }
}

export async function listModerationPhotos(eventId: string): Promise<readonly ModerationPhoto[]> {
  const { data, error } = await getServerDataClient()
    .from('photos')
    .select(PHOTO_COLUMNS)
    .eq('event_id', eventId)
    .in('status', ['pending', 'accepted', 'rejected'])
    .order('created_at', { ascending: false })

  if (error) throw error

  return await Promise.all(
    ((data ?? []) as PhotoRow[]).map(async (row) => {
      const read = await createSignedPhotoRead(row.object_path)
      return { ...toSummary(row), readUrl: read.url, readUrlExpiresAt: read.expiresAt }
    }),
  )
}

export async function listAcceptedPhotoPaths(eventId: string): Promise<readonly AcceptedPhotoPath[]> {
  const { data, error } = await getServerDataClient()
    .from('photos')
    .select('id, object_path')
    .eq('event_id', eventId)
    .eq('status', 'accepted')
    .order('created_at', { ascending: false })

  if (error) throw error
  return ((data ?? []) as readonly { id: string; object_path: string }[]).map((row) => ({
    id: row.id,
    objectPath: row.object_path,
  }))
}

function targetStatus(action: ModerationAction): 'accepted' | 'deleted' | 'rejected' {
  return action === 'accept' ? 'accepted' : action === 'reject' ? 'rejected' : 'deleted'
}

function allowedCurrentStatus(action: ModerationAction): readonly PhotoStatus[] {
  return action === 'delete' ? ['pending', 'accepted', 'rejected'] : ['pending']
}

export async function moderatePhoto(
  eventId: string,
  photoId: string,
  action: ModerationAction,
): Promise<ModerationResult> {
  const current = await findEventPhoto(eventId, photoId)
  if (!current) return { outcome: 'not_found' }

  const nextStatus = targetStatus(action)
  if (current.status === nextStatus) {
    return {
      objectPath: null,
      outcome: 'completed',
      photo: { id: current.id, status: current.status as Exclude<PhotoStatus, 'reserved'> },
    }
  }
  if (!allowedCurrentStatus(action).includes(current.status)) return { outcome: 'conflict' }

  const update = {
    deleted_at: nextStatus === 'deleted' ? new Date().toISOString() : null,
    status: nextStatus,
    updated_at: new Date().toISOString(),
  }
  const { data, error } = await getServerDataClient()
    .from('photos')
    .update(update)
    .eq('id', photoId)
    .eq('event_id', eventId)
    .eq('status', current.status)
    .select(PHOTO_COLUMNS)
    .maybeSingle()

  if (error) throw error
  if (data) {
    const updated = data as PhotoRow
    return {
      objectPath: nextStatus === 'deleted' ? updated.object_path : null,
      outcome: 'updated',
      photo: { id: updated.id, status: updated.status as Exclude<PhotoStatus, 'reserved'> },
    }
  }

  const concurrent = await findEventPhoto(eventId, photoId)
  if (!concurrent) return { outcome: 'not_found' }
  if (concurrent.status === nextStatus) {
    return {
      objectPath: null,
      outcome: 'completed',
      photo: { id: concurrent.id, status: concurrent.status as Exclude<PhotoStatus, 'reserved'> },
    }
  }
  return { outcome: 'conflict' }
}
