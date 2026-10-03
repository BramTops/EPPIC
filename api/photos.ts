import { authenticate } from '../server/auth.js'
import { eventForHost } from '../server/events.js'
import { assertExportable, createTicket } from '../server/export.js'
import { endpoint, invalid } from '../server/http.js'
import { listHostPhotos, moderate, regroup } from '../server/photos.js'
import * as read from '../server/validate.js'

export default endpoint('photos', {
  async GET({ request, url }) {
    const host = await authenticate(request)
    const access = await eventForHost(host, read.uuid(url.searchParams.get('eventId'), 'event id'))
    return listHostPhotos(access.row.id)
  },

  async POST({ request, body }) {
    const host = await authenticate(request)
    const input = await body()
    const access = await eventForHost(host, read.uuid(input.eventId, 'event id'))

    switch (input.action) {
      case 'moderate':
        return {
          changed: await moderate(
            access.row.id,
            read.uuids(input.ids, 'Photos', 200),
            read.oneOf(input.moderation, 'Moderation', ['accept', 'reject', 'delete'] as const),
          ),
        }
      case 'regroup':
        await regroup(access.row.id, read.uuid(input.photoId, 'photo id'), read.oneOf(input.regroup, 'Regroup', ['promote', 'separate'] as const))
        return { ok: true }
      case 'export':
        assertExportable(access)
        return { url: `/api/export?ticket=${createTicket(host, access.row.id)}` }
      default:
        throw invalid('Unknown action.')
    }
  },
})
