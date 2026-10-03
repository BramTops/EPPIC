// Minimal request readers. Each throws a 400 with a developer-facing message;
// the browser shows its own localized copy based on the error code.
import { isEmail, normalizeEmail } from '../shared/rules.js'
import { invalid } from './http.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const TOKEN = /^[A-Za-z0-9_-]{43}$/
const HEX64 = /^[0-9a-f]{16}$/

export function text(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > max) {
    throw invalid(`${label} must contain 1 to ${max} characters.`)
  }
  return value.trim()
}

export function optionalText(value: unknown, label: string, max: number): string | null {
  return value === null || value === undefined || (typeof value === 'string' && value.trim() === '')
    ? null
    : text(value, label, max)
}

export function integer(value: unknown, label: string, min: number, max: number): number {
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) {
    throw invalid(`${label} must be an integer from ${min} to ${max}.`)
  }
  return value as number
}

export function bool(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw invalid(`${label} must be a boolean.`)
  return value
}

export function oneOf<T extends string>(value: unknown, label: string, options: readonly T[]): T {
  if (!options.includes(value as T)) throw invalid(`${label} must be one of ${options.join(', ')}.`)
  return value as T
}

export function uuid(value: unknown, label: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw invalid(`A valid ${label} is required.`)
  return value.toLowerCase()
}

export function uuids(value: unknown, label: string, max: number): string[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > max) {
    throw invalid(`${label} must list 1 to ${max} ids.`)
  }
  return [...new Set(value.map((item) => uuid(item, label)))]
}

export function token(value: unknown): string {
  if (typeof value !== 'string' || !TOKEN.test(value)) throw invalid('A valid event link is required.')
  return value
}

export function email(value: unknown): string {
  const normalized = typeof value === 'string' ? normalizeEmail(value) : ''
  if (!isEmail(normalized)) throw invalid('A valid email address is required.')
  return normalized
}

export function instant(value: unknown, label: string): string {
  const time = typeof value === 'string' ? Date.parse(value) : Number.NaN
  if (!Number.isFinite(time)) throw invalid(`${label} must be an ISO timestamp.`)
  return new Date(time).toISOString()
}

export function timezone(value: unknown): string {
  try {
    if (typeof value === 'string' && value.length <= 64) {
      return new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions().timeZone
    }
  } catch {
    // Reported below.
  }
  throw invalid('A valid IANA timezone is required.')
}

/** 64-bit difference hash as 16 hex characters, converted to a signed bigint string for Postgres. */
export function phash(value: unknown): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string' || !HEX64.test(value)) throw invalid('Photo hash must be 16 hex characters.')
  return BigInt.asIntN(64, BigInt(`0x${value}`)).toString()
}
