import { useState, type FormEvent } from 'react'

import { useI18n } from '../../i18n'
import { errorMessage } from '../../i18n/errors'
import { api } from '../../lib/api'
import { formatDateTime } from '../../lib/time'
import { HostShell, useAccount } from './HostShell'

function Invitations() {
  const { t, locale } = useI18n()
  const account = useAccount()
  const [invitations, setInvitations] = useState(account.invitations)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null)

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      await api.account.invite(email)
      setInvitations((await api.account.get()).invitations)
      setMessage({ error: false, text: t('account.invited', { email: email.trim() }) })
      setEmail('')
    } catch (error) {
      setMessage({ error: true, text: errorMessage(t, error) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="host-main">
      <p className="eyebrow">{t('account.eyebrow')}</p>
      <h1 className="page-title">{account.email}</h1>

      <section className="panel event-form account-panel">
        <h2>{t('account.inviteTitle')}</h2>
        <p className="field-help">{t('account.inviteHelp')}</p>
        <form className="copy-row" onSubmit={invite}>
          <input
            type="email"
            required
            aria-label={t('account.inviteEmail')}
            placeholder={t('account.inviteEmail')}
            value={email}
            onChange={(change) => setEmail(change.target.value)}
          />
          <button type="submit" disabled={busy}>
            {t('account.invite')}
          </button>
        </form>
        {message ? (
          <p className={message.error ? 'form-error' : 'notice'} role={message.error ? 'alert' : 'status'}>
            {message.text}
          </p>
        ) : null}
        {invitations.length > 0 ? (
          <ul className="plain-list">
            {invitations.map((invitation) => (
              <li key={invitation.email}>
                <span>{invitation.email}</span>
                <span className="field-help">
                  {invitation.revokedAt
                    ? t('account.revoked')
                    : invitation.acceptedAt
                      ? t('account.accepted')
                      : t('account.sent', { time: formatDateTime(invitation.createdAt, locale) })}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </main>
  )
}

export default function AccountPage() {
  return (
    <HostShell>
      <Invitations />
    </HostShell>
  )
}
