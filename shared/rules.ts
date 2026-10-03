// Product rules shared by the browser (immediate feedback) and the API (the
// authority). Keep this module free of browser and Node APIs.

export const LIMITS = {
  nameLength: 40,
  subtitleLength: 80,
  maxDurationMinutes: 12 * 60,
  minDurationMinutes: 15,
  createHorizonDays: 56,
  hostPreloadDays: 7,
  slideSeconds: { min: 3, max: 30, default: 8 },
  guestCooldownSeconds: { min: 30, max: 3600, default: 60 },
  guestPhotoLimit: { min: 1, max: 100, default: 50 },
  retentionDays: 7,
  sourceBytes: 30 * 1024 * 1024,
  sourcePixels: 50_000_000,
  photoBytes: 10 * 1024 * 1024,
  thumbBytes: 512 * 1024,
} as const

/** Normalized photos fit this box without enlargement, whatever their orientation. */
export const PHOTO_BOX = { width: 3840, height: 2160, quality: 0.82 } as const
export const THUMB_BOX = { width: 480, height: 480, quality: 0.75 } as const

export const MODERATION_MODES = ['automatic', 'manual'] as const
export const INVITE_MODES = ['url', 'qr', 'both', 'hidden'] as const
export const TEXT_STYLES = ['modern', 'classic', 'timeless', 'bold'] as const
export const TEXT_EFFECTS = ['none', 'shadow', 'outline'] as const

export type ModerationMode = (typeof MODERATION_MODES)[number]
export type InviteMode = (typeof INVITE_MODES)[number]
export type TextStyle = (typeof TEXT_STYLES)[number]
export type TextEffect = (typeof TEXT_EFFECTS)[number]

export type EventPhase = 'upcoming' | 'live' | 'ended'
export type UploadPhase = 'before' | 'open' | 'closed'

type Window = Readonly<{ startsAt: string; endsAt: string }>

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

export function eventPhase(event: Window, now = Date.now()): EventPhase {
  if (now < Date.parse(event.startsAt)) return 'upcoming'
  return now < Date.parse(event.endsAt) ? 'live' : 'ended'
}

export function uploadPhase(
  event: Readonly<{ uploadsStartAt: string; uploadsEndAt: string }>,
  now = Date.now(),
): UploadPhase {
  if (now < Date.parse(event.uploadsStartAt)) return 'before'
  return now < Date.parse(event.uploadsEndAt) ? 'open' : 'closed'
}

/** Hosts may preload photos from seven days before the slideshow until it ends. */
export function hostUploadOpen(event: Window, now = Date.now()): boolean {
  return now >= Date.parse(event.startsAt) - LIMITS.hostPreloadDays * DAY && now < Date.parse(event.endsAt)
}

export function fitWithin(
  width: number,
  height: number,
  box: Readonly<{ width: number; height: number }>,
): Readonly<{ width: number; height: number }> {
  const scale = Math.min(1, box.width / width, box.height / height)
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

export type Schedule = Readonly<{
  startsAt: string
  endsAt: string
  uploadsStartAt: string
  uploadsEndAt: string
}>

export type ScheduleIssue =
  | 'invalid_time'
  | 'duration'
  | 'too_far_ahead'
  | 'already_ended'
  | 'upload_window'

/**
 * Validates a schedule. `creating` adds the creation-only rules: the slideshow
 * may start at most eight weeks ahead and must not have ended already.
 */
export function scheduleIssue(schedule: Schedule, creating: boolean, now = Date.now()): ScheduleIssue | null {
  const [start, end, uploadStart, uploadEnd] = [
    schedule.startsAt,
    schedule.endsAt,
    schedule.uploadsStartAt,
    schedule.uploadsEndAt,
  ].map(Date.parse) as [number, number, number, number]

  if ([start, end, uploadStart, uploadEnd].some((value) => !Number.isFinite(value))) return 'invalid_time'
  const minutes = (end - start) / MINUTE
  if (minutes < LIMITS.minDurationMinutes || minutes > LIMITS.maxDurationMinutes) return 'duration'
  if (uploadStart < start || uploadEnd > end || uploadEnd <= uploadStart) return 'upload_window'
  if (creating && start > now + LIMITS.createHorizonDays * DAY) return 'too_far_ahead'
  if (creating && end <= now) return 'already_ended'
  return null
}

/** Host uploads created before this instant fall outside the preload window. */
export function preloadCutoff(startsAt: string): string {
  return new Date(Date.parse(startsAt) - LIMITS.hostPreloadDays * DAY).toISOString()
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase()
}

export function isEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}
