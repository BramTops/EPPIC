import type {
  Account,
  AdminDay,
  AdminEvent,
  AdminHost,
  AdminInvitation,
  AdminRange,
  AdminStats,
  ApiErrorBody,
  ApiErrorCode,
  EventDetail,
  EventSettings,
  EventSummary,
  EventUpdate,
  HostPhoto,
  JoinState,
  ModerationAction,
  Reservation,
  ShowSnapshot,
} from '../../shared/types'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode | 'network_error',
    message: string,
    readonly detail: ApiErrorBody['error']['detail'] = {},
  ) {
    super(message)
  }
}

type Options = Readonly<{ method?: 'GET' | 'POST'; body?: unknown; auth?: boolean; keepalive?: boolean; signal?: AbortSignal }>

// Loaded lazily so guest pages never download the Supabase SDK.
async function accessToken(refresh: boolean): Promise<string | undefined> {
  const { getBrowserSupabaseClient } = await import('./supabase')
  const auth = getBrowserSupabaseClient().auth
  const { data } = refresh ? await auth.refreshSession() : await auth.getSession()
  return data.session?.access_token
}

async function request<T>(path: string, { method = 'GET', body, auth = false, keepalive, signal }: Options, retried = false): Promise<T> {
  signal?.throwIfAborted()
  const headers = new Headers({ accept: 'application/json' })
  if (body !== undefined) headers.set('content-type', 'application/json')
  if (auth) {
    const token = await accessToken(retried)
    signal?.throwIfAborted()
    if (!token) throw new ApiError(401, 'unauthorized', 'Sign in to continue.')
    headers.set('authorization', `Bearer ${token}`)
  }

  let response: Response
  try {
    response = await fetch(path, {
      method,
      headers,
      keepalive,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: keepalive ? undefined : signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
    })
  } catch {
    signal?.throwIfAborted()
    throw new ApiError(0, 'network_error', 'Network error.')
  }

  // An access token can expire between getSession and the request; refresh once.
  if (response.status === 401 && auth && !retried) return request<T>(path, { method, body, auth, keepalive, signal }, true)

  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    const error = (payload as ApiErrorBody | null)?.error
    throw new ApiError(response.status, error?.code ?? 'internal_error', error?.message ?? 'Request failed.', error?.detail)
  }
  return payload as T
}

const post = <T>(path: string, body: Record<string, unknown>, auth = true, signal?: AbortSignal) =>
  request<T>(path, { method: 'POST', body, auth, signal })

async function moderatePhotos(eventId: string, ids: readonly string[], moderation: ModerationAction, keepalive = false) {
  const batches: string[][] = []
  for (let start = 0; start < ids.length; start += 200) batches.push(ids.slice(start, start + 200))
  const send = (batch: readonly string[]) => request<{ changed: number }>('/api/photos', {
    method: 'POST', auth: true, keepalive,
    body: { action: 'moderate', eventId, ids: batch, moderation },
  })
  // Start unload requests together; normal UI requests stay sequential and bounded.
  if (keepalive) return { changed: (await Promise.all(batches.map(send))).reduce((sum, result) => sum + result.changed, 0) }
  let changed = 0
  for (const batch of batches) changed += (await send(batch)).changed
  return { changed }
}

export type UploadTarget = Readonly<{ token: string; guestId: string }> | Readonly<{ eventId: string }>

export const api = {
  account: {
    get: () => request<Account>('/api/account', { auth: true }),
    signIn: (email: string) => post('/api/account', { action: 'sign-in', email }, false),
    invite: (email: string) => post('/api/account', { action: 'invite', email }),
  },
  events: {
    list: () => request<EventSummary[]>('/api/events', { auth: true }),
    get: (id: string) => request<EventDetail>(`/api/events?id=${encodeURIComponent(id)}`, { auth: true }),
    create: (settings: Partial<EventSettings>) => post<{ id: string }>('/api/events', { action: 'create', ...settings }),
    update: (id: string, changes: EventUpdate) => post<EventDetail>('/api/events', { action: 'update', id, ...changes }),
    end: (id: string) => post<EventDetail>('/api/events', { action: 'end', id }),
    rotate: (id: string, link: 'join' | 'show') => post<EventDetail>('/api/events', { action: 'rotate', id, link }),
    cohost: (id: string, email: string, add: boolean) =>
      post<EventDetail>('/api/events', { action: 'cohost', id, email, add }),
  },
  photos: {
    list: (eventId: string) => request<HostPhoto[]>(`/api/photos?eventId=${encodeURIComponent(eventId)}`, { auth: true }),
    moderate: moderatePhotos,
    regroup: (eventId: string, photoId: string, regroup: 'promote' | 'separate') =>
      post('/api/photos', { action: 'regroup', eventId, photoId, regroup }),
    exportUrl: (eventId: string) => post<{ url: string }>('/api/photos', { action: 'export', eventId }),
  },
  uploads: {
    reserve: (target: UploadTarget, submissionId: string, signal?: AbortSignal) =>
      post<Reservation>('/api/uploads', { action: 'reserve', submissionId, ...target }, 'eventId' in target, signal),
    finalize: (target: UploadTarget, photoId: string, phash: string, signal?: AbortSignal) =>
      post<{ status: 'pending' | 'accepted' }>('/api/uploads', { action: 'finalize', photoId, phash, ...target }, 'eventId' in target, signal),
    abandon: (target: UploadTarget, photoId: string) =>
      post('/api/uploads', { action: 'abandon', photoId, ...target }, 'eventId' in target),
  },
  join: (token: string, guestId: string) => post<JoinState>('/api/join', { token, guestId }, false),
  show: (token: string, cached: readonly { id: string; expiresAt: string }[], shown: readonly string[]) =>
    post<ShowSnapshot>('/api/show', { token, cached, shown }, false),
  admin: {
    stats: (months: AdminRange) => request<AdminStats>(`/api/admin?view=stats&months=${months}`, { auth: true }),
    daily: (months: AdminRange) => request<AdminDay[]>(`/api/admin?view=daily&months=${months}`, { auth: true }),
    hosts: (q: string) => request<AdminHost[]>(`/api/admin?view=hosts&q=${encodeURIComponent(q)}`, { auth: true }),
    invitations: () => request<AdminInvitation[]>('/api/admin?view=invitations', { auth: true }),
    events: () => request<AdminEvent[]>('/api/admin?view=events', { auth: true }),
    act: (action: string, params: Record<string, unknown>) => post('/api/admin', { action, ...params }),
  },
}
