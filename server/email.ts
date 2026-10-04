import { createHash } from 'node:crypto'

import { env } from './env.js'
import { HttpError } from './http.js'

export type HostInvitation = Readonly<{
  email: string
  created_at: string
  accepted_at: string | null
  revoked_at: string | null
}>

const deliveryFailure = () => new HttpError(
  502, 'email_failed', 'Access was granted, but the invitation email could not be sent. Retry the invitation to send it.',
)

/** Access must be persisted before sending. Retries reuse the same provider key. */
export async function sendHostInvitation(invitation: HostInvitation): Promise<void> {
  if (invitation.revoked_at) throw new HttpError(409, 'conflict', 'This invitation was revoked. No email was sent.')
  if (invitation.accepted_at) throw new HttpError(409, 'conflict', 'This invitation was already accepted. No email was sent.')

  const config = env()
  if (!config.resendApiKey || !config.resendFromEmail) throw deliveryFailure()

  const signInUrl = `${config.appOrigin}/host/sign-in`
  const text = [
    'Je bent uitgenodigd voor EPPIC!',
    'Je kunt als host evenementen maken en foto’s verzamelen. Meld je aan met dit e-mailadres:',
    signInUrl,
    '',
    'You are invited to EPPIC!',
    'As a host, you can create events and collect photos. Sign in using this email address:',
    signInUrl,
    '',
    'EPPIC',
  ].join('\n')
  const key = createHash('sha256').update(`${invitation.email}\n${invitation.created_at}`).digest('hex')
  let response: Response
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${config.resendApiKey}`,
        'content-type': 'application/json',
        'Idempotency-Key': `host-invitation-${key}`,
      },
      body: JSON.stringify({
        from: `EPPIC <${config.resendFromEmail}>`,
        to: [invitation.email],
        subject: 'Uitnodiging voor EPPIC / Invitation to EPPIC',
        text,
      }),
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    // Provider/network errors can contain tokens or recipient data. Never expose them.
    throw deliveryFailure()
  }
  if (!response.ok) throw deliveryFailure()
}
