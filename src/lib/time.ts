// Event times are stored as UTC instants but edited as wall-clock times in
// the event's IANA timezone. These helpers use Intl only (no date library).

type Parts = Readonly<{ year: number; month: number; day: number; hour: number; minute: number }>

function zonedParts(utcMs: number, timeZone: string): Parts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(utcMs))
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') }
}

function offsetMs(utcMs: number, timeZone: string): number {
  const p = zonedParts(utcMs, timeZone)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(utcMs / 60_000) * 60_000
}

const pad = (value: number) => String(value).padStart(2, '0')

/** UTC ISO instant → `YYYY-MM-DDTHH:mm` in the given timezone (for datetime-local inputs). */
export function toLocalInput(iso: string, timeZone: string): string {
  const p = zonedParts(Date.parse(iso), timeZone)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`
}

/**
 * Wall-clock `YYYY-MM-DDTHH:mm` in a timezone → UTC instant. The second pass
 * corrects the guess when the offset differs on either side of a DST change.
 */
export function fromLocalInput(local: string, timeZone: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) throw new RangeError('Invalid local time.')
  const [date = '', time = ''] = local.split('T')
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const guess = Date.UTC(year!, month! - 1, day!, hour!, minute!)
  const first = guess - offsetMs(guess, timeZone)
  const second = guess - offsetMs(first, timeZone)
  const instant = new Date(second)
  // DST gaps and impossible dates must not silently move an event's start.
  if (!Number.isFinite(second) || toLocalInput(instant.toISOString(), timeZone) !== local) {
    throw new RangeError('This local time does not exist in the selected timezone.')
  }
  return instant
}

export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

export function timeZones(): readonly string[] {
  return typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [browserTimeZone()]
}

export function formatDateTime(iso: string, locale: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(iso))
}

export function formatTime(iso: string, locale: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone }).format(
    new Date(iso),
  )
}

/** `1:05:09` / `4:09` countdown text. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(total / 3600)
  const rest = `${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`
  return hours > 0 ? `${hours}:${rest}` : rest.replace(/^0/, '')
}
