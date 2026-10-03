import { authenticate } from '../server/auth.js'
import {
  createEvent,
  endEvent,
  eventDetail,
  eventForHost,
  listEvents,
  readSettings,
  rotateToken,
  setCohost,
  updateEvent,
} from '../server/events.js'
import { endpoint, invalid } from '../server/http.js'
import * as read from '../server/validate.js'

export default endpoint('events', {
  async GET({ request, url }) {
    const host = await authenticate(request)
    const id = url.searchParams.get('id')
    return id ? eventDetail(await eventForHost(host, read.uuid(id, 'event id'))) : listEvents(host)
  },

  async POST({ request, body }) {
    const host = await authenticate(request)
    const input = await body()

    if (input.action === 'create') return { id: await createEvent(host, readSettings(input)) }

    const access = await eventForHost(host, read.uuid(input.id, 'event id'))
    switch (input.action) {
      case 'update': {
        const confirm = input.confirmDeletions === undefined ? undefined : read.integer(input.confirmDeletions, 'Confirmation', 0, 10_000)
        await updateEvent(access, readSettings(input), confirm)
        break
      }
      case 'end':
        await endEvent(access)
        break
      case 'rotate':
        await rotateToken(access, read.oneOf(input.link, 'Link', ['join', 'show'] as const))
        break
      case 'cohost':
        await setCohost(access, host, read.email(input.email), read.bool(input.add, 'Add'))
        break
      default:
        throw invalid('Unknown action.')
    }
    return eventDetail(await eventForHost(host, access.row.id))
  },
})
