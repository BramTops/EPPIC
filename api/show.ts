import { eventByToken } from '../server/events.js'
import { endpoint, invalid } from '../server/http.js'
import { showSnapshot } from '../server/photos.js'
import * as read from '../server/validate.js'

export default endpoint('show', {
  async POST({ body }) {
    const input = await body()
    const event = await eventByToken('show_token', read.token(input.token))

    // The client reports which read URLs it already holds, so each poll only
    // signs new or near-expiry photos.
    const cached = new Map<string, number>()
    if (!Array.isArray(input.cached) || input.cached.length > 2000) throw invalid('cached must be a list.')
    for (const entry of input.cached as { id?: unknown; expiresAt?: unknown }[]) {
      cached.set(read.uuid(entry?.id, 'photo id'), Date.parse(read.instant(entry?.expiresAt, 'expiresAt')))
    }
    const shown = Array.isArray(input.shown) && input.shown.length > 0 ? read.uuids(input.shown, 'Shown', 100) : []
    return showSnapshot(event, cached, shown)
  },
})
