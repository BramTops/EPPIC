import { randomBytes } from 'node:crypto'

import { getServerDataClient } from './data.js'

export type EventStatus = 'draft' | 'ended' | 'live'
export type ModerationMode = 'automatic' | 'manual'

type EventRow = Readonly<{
  created_at: string
  id: string
  internal_name: string
  join_token: string
  moderation_mode: ModerationMode
  owner_id: string
  public_title: string | null
  show_token: string
  status: EventStatus
  updated_at: string
}>

export type EventSummary = Readonly<{
  createdAt: string
  id: string
  internalName: string
  moderationMode: ModerationMode
  publicTitle: string | null
  status: EventStatus
  updatedAt: string
}>

export type EventDetail = EventSummary &
  Readonly<{
    joinUrl: string
    showUrl: string
  }>

export type EventFields = Readonly<{
  internalName: string
  moderationMode: ModerationMode
  publicTitle: string | null
}>

export type JoinEvent = Readonly<{
  id: string
  moderationMode: ModerationMode
  publicTitle: string | null
  status: EventStatus
}>

export type ShowEvent = Readonly<{
  id: string
  publicTitle: string | null
  status: EventStatus
}>

const EVENT_COLUMNS =
  'id, owner_id, internal_name, public_title, status, moderation_mode, join_token, show_token, created_at, updated_at'

function createToken(): string {
  return randomBytes(32).toString('base64url')
}

function createTokenPair(): Readonly<{ joinToken: string; showToken: string }> {
  const joinToken = createToken()
  let showToken = createToken()
  while (showToken === joinToken) showToken = createToken()
  return { joinToken, showToken }
}

function toSummary(row: EventRow): EventSummary {
  return {
    createdAt: row.created_at,
    id: row.id,
    internalName: row.internal_name,
    moderationMode: row.moderation_mode,
    publicTitle: row.public_title,
    status: row.status,
    updatedAt: row.updated_at,
  }
}

function toDetail(row: EventRow, appOrigin: string): EventDetail {
  return {
    ...toSummary(row),
    joinUrl: `${appOrigin}/join#${row.join_token}`,
    showUrl: `${appOrigin}/show#${row.show_token}`,
  }
}

export async function listOwnedEvents(ownerId: string): Promise<readonly EventSummary[]> {
  const { data, error } = await getServerDataClient()
    .from('events')
    .select(EVENT_COLUMNS)
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false })

  if (error) throw error
  return ((data ?? []) as EventRow[]).map(toSummary)
}

async function findOwnedEventRow(ownerId: string, eventId: string): Promise<EventRow | null> {
  const { data, error } = await getServerDataClient()
    .from('events')
    .select(EVENT_COLUMNS)
    .eq('id', eventId)
    .eq('owner_id', ownerId)
    .maybeSingle()

  if (error) throw error
  return data as EventRow | null
}

export async function getOwnedEvent(
  ownerId: string,
  eventId: string,
  appOrigin: string,
): Promise<EventDetail | null> {
  const row = await findOwnedEventRow(ownerId, eventId)
  return row ? toDetail(row, appOrigin) : null
}

export async function ownerHasEvent(ownerId: string, eventId: string): Promise<boolean> {
  return (await findOwnedEventRow(ownerId, eventId)) !== null
}

export async function findEventByJoinToken(joinToken: string): Promise<JoinEvent | null> {
  const { data, error } = await getServerDataClient()
    .from('events')
    .select('id, public_title, status, moderation_mode')
    .eq('join_token', joinToken)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  return {
    id: data.id as string,
    moderationMode: data.moderation_mode as ModerationMode,
    publicTitle: data.public_title as string | null,
    status: data.status as EventStatus,
  }
}

export async function findEventByShowToken(showToken: string): Promise<ShowEvent | null> {
  const { data, error } = await getServerDataClient()
    .from('events')
    .select('id, public_title, status')
    .eq('show_token', showToken)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  return {
    id: data.id as string,
    publicTitle: data.public_title as string | null,
    status: data.status as EventStatus,
  }
}

export async function createOwnedEvent(
  ownerId: string,
  fields: EventFields,
  appOrigin: string,
): Promise<EventDetail> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { joinToken, showToken } = createTokenPair()
    const { data, error } = await getServerDataClient()
      .from('events')
      .insert({
        internal_name: fields.internalName,
        join_token: joinToken,
        moderation_mode: fields.moderationMode,
        owner_id: ownerId,
        public_title: fields.publicTitle,
        show_token: showToken,
      })
      .select(EVENT_COLUMNS)
      .single()

    if (!error && data) return toDetail(data as EventRow, appOrigin)
    if (error?.code !== '23505' || attempt === 1) throw error
  }

  throw new Error('Event token generation failed')
}

export type EventMutationResult =
  | Readonly<{ event: EventDetail; outcome: 'updated' }>
  | Readonly<{ outcome: 'conflict' | 'not_found' }>

export async function updateOwnedEvent(
  ownerId: string,
  eventId: string,
  fields: Partial<EventFields>,
  appOrigin: string,
): Promise<EventMutationResult> {
  const { data, error } = await getServerDataClient()
    .from('events')
    .update({
      ...(fields.internalName === undefined ? {} : { internal_name: fields.internalName }),
      ...(fields.moderationMode === undefined
        ? {}
        : { moderation_mode: fields.moderationMode }),
      ...(fields.publicTitle === undefined ? {} : { public_title: fields.publicTitle }),
      updated_at: new Date().toISOString(),
    })
    .eq('id', eventId)
    .eq('owner_id', ownerId)
    .in('status', ['draft', 'live'])
    .select(EVENT_COLUMNS)
    .maybeSingle()

  if (error) throw error
  if (data) return { event: toDetail(data as EventRow, appOrigin), outcome: 'updated' }

  const current = await findOwnedEventRow(ownerId, eventId)
  return current ? { outcome: 'conflict' } : { outcome: 'not_found' }
}

export async function transitionOwnedEvent(
  ownerId: string,
  eventId: string,
  currentStatus: 'draft' | 'live',
  nextStatus: 'ended' | 'live',
  appOrigin: string,
): Promise<EventMutationResult> {
  const { data, error } = await getServerDataClient()
    .from('events')
    .update({ status: nextStatus, updated_at: new Date().toISOString() })
    .eq('id', eventId)
    .eq('owner_id', ownerId)
    .eq('status', currentStatus)
    .select(EVENT_COLUMNS)
    .maybeSingle()

  if (error) throw error
  if (data) return { event: toDetail(data as EventRow, appOrigin), outcome: 'updated' }

  const current = await findOwnedEventRow(ownerId, eventId)
  return current ? { outcome: 'conflict' } : { outcome: 'not_found' }
}
