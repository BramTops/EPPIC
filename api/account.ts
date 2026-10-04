import { authenticate, requestSignIn } from '../server/auth.js'
import { db, must } from '../server/db.js'
import { sendHostInvitation, type HostInvitation } from '../server/email.js'
import { endpoint, HttpError, invalid } from '../server/http.js'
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
      const email = read.email(input.email)
      // Any host may invite; existing grants are left as is, including revocation.
      must(
        await db()
          .from('host_invitations')
          .upsert({ email, invited_by: host.id }, { ignoreDuplicates: true }),
      )
      const invitation = must(await db().from('host_invitations')
        .select('email, created_at, accepted_at, revoked_at, invited_by')
        .eq('email', email).single()) as HostInvitation & { invited_by: string | null }
      if (invitation.revoked_at) throw new HttpError(409, 'conflict', 'This invitation was revoked. No email was sent.')
      // Do not let another host resend someone else's invitation.
      if (invitation.invited_by !== host.id) throw new HttpError(409, 'conflict', 'This address was already invited by another host. No email was sent.')
      if (invitation.accepted_at) throw new HttpError(409, 'conflict', 'This invitation was already accepted. No email was sent.')
      if (must(await db().rpc('sign_in_eligibility', { p_email: email })) !== 'eligible') {
        throw new HttpError(409, 'conflict', 'This account cannot sign in. No invitation email was sent.')
      }
      await sendHostInvitation(invitation)
      return { ok: true }
    }
    throw invalid('Unknown action.')
  },
})
