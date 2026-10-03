import { authenticate } from '../server/auth.js'
import { type EventRow, eventByToken, eventForHost } from '../server/events.js'
import { endpoint, invalid } from '../server/http.js'
import { abandonGuestPhoto, finalizePhoto, reserveGuestPhoto, reserveHostPhoto } from '../server/photos.js'
import * as read from '../server/validate.js'

// Guests authenticate with the join token plus their anonymous guest id;
// hosts with their session and event access. Both share one upload contract.
export default endpoint('uploads', {
  async POST({ request, body }) {
    const input = await body()
    const guest = input.token !== undefined
    let event: EventRow
    let guestId: string | null = null
    let host = null
    if (guest) {
      event = await eventByToken('join_token', read.token(input.token))
      guestId = read.uuid(input.guestId, 'guest id')
    } else {
      host = await authenticate(request)
      event = (await eventForHost(host, read.uuid(input.eventId, 'event id'))).row
    }

    switch (input.action) {
      case 'reserve': {
        const submissionId = read.uuid(input.submissionId, 'submission id')
        return host ? reserveHostPhoto(event, host, submissionId) : reserveGuestPhoto(event, guestId!, submissionId)
      }
      case 'finalize':
        return {
          status: await finalizePhoto(event.id, read.uuid(input.photoId, 'photo id'), read.phash(input.phash), guestId),
        }
      case 'abandon':
        if (guestId) await abandonGuestPhoto(event.id, read.uuid(input.photoId, 'photo id'), guestId)
        return { ok: true }
      default:
        throw invalid('Unknown action.')
    }
  },
})
