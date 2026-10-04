// API contract shared by the browser and the server.
import type {
  EventPhase,
  InviteMode,
  ModerationMode,
  ScheduleIssue,
  TextEffect,
  TextStyle,
} from './rules.js'

export type ApiErrorCode =
  | 'invalid_request'
  | 'method_not_allowed'
  | 'unauthorized'
  | 'forbidden'
  | 'suspended'
  | 'not_found'
  | 'conflict'
  | 'name_taken'
  | 'schedule_invalid'
  | 'schedule_locked'
  | 'confirmation_required'
  | 'event_unavailable'
  | 'uploads_closed'
  | 'cooldown'
  | 'limit_reached'
  | 'upload_in_progress'
  | 'invalid_photo'
  | 'upload_failed'
  | 'export_unavailable'
  | 'email_failed'
  | 'internal_error'

export type ApiErrorBody = Readonly<{
  error: Readonly<{
    code: ApiErrorCode
    message: string
    // confirmation_required: { count }, cooldown: { retryAt }, schedule_invalid: { issue }
    detail?: Readonly<{ count?: number; retryAt?: string; issue?: ScheduleIssue }>
  }>
}>

export type Role = 'owner' | 'cohost'

export type PublicDisplay = Readonly<{
  publicTitle: string | null
  publicSubtitle: string | null
  titleStyle: TextStyle
  subtitleStyle: TextStyle
  titleEffect: TextEffect
  subtitleEffect: TextEffect
}>

export type EventSettings = PublicDisplay &
  Readonly<{
    internalName: string
    timezone: string
    startsAt: string
    endsAt: string
    uploadsStartAt: string
    uploadsEndAt: string
    enabled: boolean
    moderationMode: ModerationMode
    allowCamera: boolean
    allowLibrary: boolean
    slideSeconds: number
    inviteMode: InviteMode
    guestCooldownSeconds: number
    guestPhotoLimit: number
  }>

export type EventSummary = Readonly<{
  id: string
  role: Role
  internalName: string
  publicTitle: string | null
  timezone: string
  startsAt: string
  endsAt: string
  enabled: boolean
  pendingCount: number
  publicSubtitle: string | null
  deleteAfter: string | null
  /** Signed thumbnail of the newest accepted photo; null when there is none. */
  coverUrl: string | null
}>

export type EventDetail = EventSettings &
  Readonly<{
    id: string
    role: Role
    joinUrl: string
    showUrl: string
    deleteAfter: string | null
    // Only the owner manages (and sees) co-host grants.
    cohosts: readonly string[] | null
    counts: Readonly<{ pending: number; accepted: number; total: number }>
  }>

export type EventUpdate = Partial<EventSettings> & Readonly<{ confirmDeletions?: number }>

export type HostPhoto = Readonly<{
  id: string
  status: 'pending' | 'accepted'
  createdAt: string
  width: number
  height: number
  hostUpload: boolean
  groupId: string | null
  groupSize: number
  displayCount: number
  thumbUrl: string
  fullUrl: string
}>

export type ModerationAction = 'accept' | 'reject' | 'delete'

export type GuestUploadStatus = 'processing' | 'pending' | 'accepted' | 'rejected' | 'failed'

export type JoinState = Readonly<{
  event: Readonly<{
    publicTitle: string | null
    publicSubtitle: string | null
    moderationMode: ModerationMode
    allowCamera: boolean
    allowLibrary: boolean
    uploadsStartAt: string
    uploadsEndAt: string
    cooldownSeconds: number
    photoLimit: number
  }>
  guest: Readonly<{
    used: number
    nextAllowedAt: string | null
    uploads: readonly Readonly<{ id: string; status: GuestUploadStatus }>[]
  }>
  serverTime: string
}>

export type Reservation = Readonly<{
  photoId: string
  // Absent when the submission was already finalized by an earlier attempt.
  uploadUrl?: string
  thumbUploadUrl?: string
}>

export type ShowPhoto = Readonly<{
  id: string
  createdAt: string
  displayCount: number
  lastShownAt: string | null
  url?: string
  expiresAt?: string
}>

export type ShowSnapshot = Readonly<{
  phase: EventPhase
  display: PublicDisplay &
    Readonly<{ slideSeconds: number; inviteMode: InviteMode; startsAt: string; endsAt: string }>
  joinUrl: string | null
  photos: readonly ShowPhoto[]
  serverTime: string
}>

export type Invitation = Readonly<{
  email: string
  createdAt: string
  acceptedAt: string | null
  revokedAt: string | null
}>

export type Account = Readonly<{
  email: string
  isAdmin: boolean
  invitations: readonly Invitation[]
}>

export type AdminStats = Readonly<{
  hosts: Readonly<{ total: number; active: number; suspended: number }>
  invitations: Readonly<{ issued: number; accepted: number; revoked: number }>
  events: Readonly<{ upcoming: number; active: number; ended: number }>
  photos: Readonly<{
    uploaded: number
    processing: number
    pending: number
    accepted: number
    rejected: number
    failed: number
    deleted: number
    avgReadySeconds: number | null
  }>
  storageBytes: number
  /** Configured photo-storage quota; the ring and the 80% retention pressure are relative to it. */
  storageQuotaBytes: number
}>

export type AdminRange = 1 | 3 | 6 | 12

/** One UTC day of photo activity; days without activity are omitted. */
export type AdminDay = Readonly<{
  day: string // YYYY-MM-DD
  uploaded: number
  accepted: number
  rejected: number
}>

export type AdminHost = Readonly<{
  userId: string
  email: string
  createdAt: string
  lastSeenAt: string
  suspendedAt: string | null
  deletedAt: string | null
  /** Events this host owns. */
  eventCount: number
}>

export type AdminInvitation = Invitation & Readonly<{ invitedBy: string | null }>

export type AdminEvent = Readonly<{
  id: string
  internalName: string
  ownerEmail: string | null
  startsAt: string
  endsAt: string
  enabled: boolean
  photoCount: number
  guestCount: number
}>
