import { assertHostActive } from '../server/auth.js'
import { env } from '../server/env.js'
import { eventForHost } from '../server/events.js'
import { assertExportable, exportResponse, readTicket } from '../server/export.js'
import { endpoint } from '../server/http.js'

// Browser navigation target: the ZIP streams straight to disk instead of
// being assembled in page memory. Access is re-checked when the ticket is used.
export default endpoint('export', {
  async GET({ url }) {
    const ticket = readTicket(url.searchParams.get('ticket'))
    const host = { id: ticket.userId, email: ticket.email, isAdmin: env().adminEmails.has(ticket.email) }
    await assertHostActive(host)
    const access = await eventForHost(host, ticket.eventId)
    assertExportable(access)
    return exportResponse(access)
  },
})
