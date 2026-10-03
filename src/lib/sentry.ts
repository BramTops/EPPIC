import type { ErrorEvent } from '@sentry/browser'

// Error monitoring only: no tracing, no replay, no default PII. Join and show
// URLs carry capability tokens in the fragment and export URLs carry tickets
// in the query, so both are stripped from every URL Sentry would record.

let sentry: Promise<typeof import('@sentry/browser') | null> | null = null

const scrubUrl = (url: string) => url.replace(/[?#].*$/, '')

export function scrub(event: ErrorEvent): ErrorEvent {
  if (event.request?.url) event.request.url = scrubUrl(event.request.url)
  if (event.request) {
    delete event.request.headers
    delete event.request.cookies
    delete event.request.data
    delete event.request.query_string
  }
  delete event.user
  for (const crumb of event.breadcrumbs ?? []) {
    if (typeof crumb.data?.url === 'string') crumb.data.url = scrubUrl(crumb.data.url)
    if (typeof crumb.data?.to === 'string') crumb.data.to = scrubUrl(crumb.data.to)
    if (typeof crumb.data?.from === 'string') crumb.data.from = scrubUrl(crumb.data.from)
  }
  return event
}

export function initSentry(dsn: string | null): void {
  if (!dsn) return
  sentry = import('@sentry/browser').then((module) => {
    module.init({
      dsn,
      dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
      tracesSampleRate: 0,
      beforeSend: scrub,
    })
    return module
  }).catch(() => null)
}

/** Reports a handled problem (for example a photo that failed to process). */
export function reportProblem(name: string, tags: Record<string, string>): void {
  void sentry?.then((module) => module?.captureMessage(name, { level: 'warning', tags }))
}
