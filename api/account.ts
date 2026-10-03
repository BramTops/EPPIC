import { authenticate, requestSignIn } from '../server/auth.js'
import { db, must } from '../server/db.js'
import { endpoint, invalid } from '../server/http.js'
import * as read from '../server/validate.js'
import type { Account } from '../shared/types.js'

const iso = (value: string | null | undefined) => (value ? new Date(value).toISOString() : null)

export default endpoint('account', {
  async GET({ request }): Promise<Account> {
    const host = await authenticate(request)
    const rows = must(
      await db()
        .from('host_invitations')
        .select('email, created_at, accepted_at, revoked_at')
        .eq('invited_by', host.id)
        .order('created_at', { ascending: false }),
    ) as Record<string, string | null>[]
    return {
      email: host.email,
      isAdmin: host.isAdmin,
      invitations: rows.map((row) => ({
        email: row.email!,
        createdAt: iso(row.created_at)!,
        acceptedAt: iso(row.accepted_at),
        revokedAt: iso(row.revoked_at),
      })),
    }
  },

  async POST({ request, body }) {
    const input = await body()
    if (input.action === 'sign-in') {
      await requestSignIn(read.email(input.email))
      return { ok: true }
    }

    const host = await authenticate(request)
    if (input.action === 'invite') {
      // Any host may invite; an existing invitation (or account) is left as is.
      must(
        await db()
          .from('host_invitations')
          .upsert({ email: read.email(input.email), invited_by: host.id }, { ignoreDuplicates: true }),
      )
      return { ok: true }
    }
    throw invalid('Unknown action.')
  },
})
