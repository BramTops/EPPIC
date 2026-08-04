import { apiRequest } from '../../lib/http'

export type EventStatus = 'draft' | 'ended' | 'live'
export type ModerationMode = 'automatic' | 'manual'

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

export async function listEvents(token: string): Promise<readonly EventSummary[]> {
  const response = await apiRequest<{ data: { events: readonly EventSummary[] } }>('/api/events', {
    token,
  })
  return response.data.events
}

export async function getEvent(token: string, id: string): Promise<EventDetail> {
  const response = await apiRequest<{ data: { event: EventDetail } }>(
    `/api/events?id=${encodeURIComponent(id)}`,
    { token },
  )
  return response.data.event
}

export async function createEvent(token: string, fields: EventFields): Promise<EventDetail> {
  const response = await apiRequest<{ data: { event: EventDetail } }>('/api/events', {
    body: { action: 'create', ...fields },
    method: 'POST',
    token,
  })
  return response.data.event
}

export async function updateEvent(
  token: string,
  id: string,
  fields: Partial<EventFields>,
): Promise<EventDetail> {
  const response = await apiRequest<{ data: { event: EventDetail } }>('/api/events', {
    body: { action: 'update', id, ...fields },
    method: 'POST',
    token,
  })
  return response.data.event
}

export async function transitionEvent(
  token: string,
  id: string,
  action: 'end' | 'start',
): Promise<EventDetail> {
  const response = await apiRequest<{ data: { event: EventDetail } }>('/api/events', {
    body: { action, id },
    method: 'POST',
    token,
  })
  return response.data.event
}
