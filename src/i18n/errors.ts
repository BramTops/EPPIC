import { ApiError } from '../lib/api'
import { PhotoError } from '../lib/image'
import type { MessageKey } from './en'
import type { Translate } from './index'

/** The server's English messages are for developers; users get localized copy per error code. */
export function errorMessage(t: Translate, error: unknown): string {
  if (error instanceof PhotoError) return t(`photoError.${error.reason}` as MessageKey)
  if (error instanceof ApiError) return t(`error.${error.code}` as MessageKey)
  return t('error.internal_error')
}
