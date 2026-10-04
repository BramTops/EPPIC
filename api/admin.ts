import type { AdminRange } from '../shared/types.js'
import {
  daily,
  deleteAccount,
  events,
  hosts,
  invitations,
  revokeInvitation,
  setEventEnabled,
  setSuspended,
  stats,
} from '../server/admin.js'
import { authenticate, requireAdmin } from '../server/auth.js'
import { endpoint, invalid } from '../server/http.js'
import * as read from '../server/validate.js'

export default endpoint('admin', {
  async GET({ request, url }) {
    requireAdmin(await authenticate(request))
    const params = url.searchParams
    const months = () =>
      Number(read.oneOf(params.get('months') ?? '1', 'Months', ['1', '3', '6', '12'] as const)) as AdminRange
    switch (params.get('view')) {
      case 'stats':
        return stats(months())
      case 'daily':
        return daily(months())
      case 'hosts':
        return hosts((params.get('q') ?? '').trim().slice(0, 100))
      case 'invitations':
        return invitations()
      case 'events':
        return events()
      default:
        throw invalid('Unknown view.')
    }
  },

  async POST({ request, body }) {
    const admin = await authenticate(request)
    requireAdmin(admin)
    const input = await body()
    const userId = () => {
      const id = read.uuid(input.userId, 'user id')
      if (id === admin.id) throw invalid('Administrators cannot change their own account here.')
      return id
    }

    switch (input.action) {
      case 'suspend':
      case 'restore':
        await setSuspended(userId(), input.action === 'suspend')
        break
      case 'delete-account':
        await deleteAccount(userId())
        break
      case 'revoke-invitation':
        await revokeInvitation(read.email(input.email))
        break
      case 'event-enabled':
        await setEventEnabled(read.uuid(input.eventId, 'event id'), read.bool(input.enabled, 'Enabled'))
        break
      default:
        throw invalid('Unknown action.')
    }
    return { ok: true }
  },
})
