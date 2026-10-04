import { useState, type CSSProperties, type FormEvent } from 'react'

import type { Account } from '../../../shared/types'
import { LanguageSwitch, useI18n } from '../../i18n'
import type { MessageKey } from '../../i18n/en'
import { errorMessage } from '../../i18n/errors'
import { api } from '../../lib/api'
import { formatDateTime } from '../../lib/time'
import { Icon, type IconName } from '../../ui/Icon'
import { ThemeToggle } from '../../ui/theme'
import { HostAppBar, HostShell, initials, useAccount, useSignOut } from './HostShell'
import './account.css'

type Invitation = Account['invitations'][number]

const stagger = (index: number) => ({ '--i': index }) as CSSProperties

function Profile({ account }: Readonly<{ account: Account }>) {
  const { t } = useI18n()
  return (
    <section className="card account-card account-profile rise" style={stagger(1)} aria-labelledby="account-profile-title">
      <span className="avatar account-avatar" aria-hidden="true">
        {initials(account.email)}
      </span>
      <div className="account-profile-text">
        <h2 id="account-profile-title" className="account-label">
          {t('account.profile')}
        </h2>
        <p className="account-email">{account.email}</p>
        <div className="badge-row">
          <span className="chip">
            <Icon name="user" size="sm" />
            {t('account.host')}
          </span>
          {account.isAdmin ? (
            <span className="chip chip--violet">
              <Icon name="shield" size="sm" />
              {t('host.admin')}
            </span>
          ) : null}
        </div>
      </div>
    </section>
  )
}

function Preferences() {
  const { t } = useI18n()
  const { signOut, leaving, leaveError } = useSignOut()
  return (
    <section className="card account-card rise" style={stagger(2)} aria-labelledby="account-prefs-title">
      <div className="account-card-head">
        <h2 id="account-prefs-title">{t('account.preferences')}</h2>
        <p className="field-help">{t('account.preferencesHelp')}</p>
      </div>
      <ul className="account-rows">
        <li className="account-row">
          <span className="account-row-icon account-row-icon--cyan" aria-hidden="true">
            <Icon name="screen" size="sm" />
          </span>
          <span className="account-row-text">
            <b>{t('account.language')}</b>
            <small>{t('account.languageHelp')}</small>
          </span>
          <LanguageSwitch />
        </li>
        <li className="account-row">
          <span className="account-row-icon account-row-icon--violet" aria-hidden="true">
            <Icon name="moon" size="sm" />
          </span>
          <span className="account-row-text">
            <b>{t('account.theme')}</b>
            <small>{t('account.themeHelp')}</small>
          </span>
          <ThemeToggle />
        </li>
      </ul>
      <button type="button" className="btn btn--danger btn--block account-signout" disabled={leaving} onClick={() => void signOut()}>
        <Icon name="logout" size="sm" />
        {t('host.signOut')}
      </button>
      {leaveError ? <p className="form-error" role="alert">{leaveError}</p> : null}
    </section>
  )
}

const STATUS: Readonly<Record<'accepted' | 'revoked' | 'pending', { chip: string; icon: IconName; label: MessageKey }>> = {
  accepted: { chip: 'chip--green', icon: 'check', label: 'account.accepted' },
  revoked: { chip: 'chip--coral', icon: 'x', label: 'account.revoked' },
  pending: { chip: 'chip--amber', icon: 'clock', label: 'account.pending' },
}

const statusOf = (invitation: Invitation) => (invitation.revokedAt ? 'revoked' : invitation.acceptedAt ? 'accepted' : 'pending')

function InvitationRow({ invitation }: Readonly<{ invitation: Invitation }>) {
  const { t, locale } = useI18n()
  const status = statusOf(invitation)
  const { chip, icon, label } = STATUS[status]
  return (
    <li className={`account-invitation is-${status}`}>
      <span className="avatar account-invitation-avatar" aria-hidden="true">
        {initials(invitation.email)}
      </span>
      <span className="account-invitation-text">
        <b>{invitation.email}</b>
        <small>{t('account.sent', { time: formatDateTime(invitation.createdAt, locale) })}</small>
      </span>
      <span className={`chip ${chip}`}>
        <Icon name={icon} size="sm" />
        {t(label)}
      </span>
    </li>
  )
}

function Invitations() {
  const { t } = useI18n()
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
    <>
      <section className="card account-invite rise" style={stagger(3)} aria-labelledby="account-invite-title">
        <div className="tile tile--violet account-invite-head">
          <span className="orb account-orb" aria-hidden="true">
            <Icon name="mail" size="lg" />
          </span>
          <div>
            <h2 id="account-invite-title">{t('account.inviteTitle')}</h2>
            <p>{t('account.inviteHelp')}</p>
          </div>
        </div>
        <div className="account-invite-body">
          <form className="account-invite-form" onSubmit={invite}>
            <input
              type="email"
              required
              inputMode="email"
              autoComplete="off"
              aria-label={t('account.inviteEmail')}
              placeholder={t('account.inviteEmail')}
              value={email}
              onChange={(change) => setEmail(change.target.value)}
            />
            <button type="submit" className="btn btn--violet" disabled={busy}>
              <Icon name="send" size="sm" />
              {t('account.invite')}
            </button>
          </form>
          <div aria-live="polite" className="account-feedback">
            {message ? (
              <p className={message.error ? 'form-error' : 'notice notice--success'} role={message.error ? 'alert' : undefined}>
                {message.text}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <section className="card account-card rise" style={stagger(4)} aria-labelledby="account-invitations-title">
        <div className="account-card-head account-card-head--row">
          <h2 id="account-invitations-title">{t('account.invitations')}</h2>
          {invitations.length > 0 ? <span className="chip">{invitations.length}</span> : null}
        </div>
        {invitations.length > 0 ? (
          <ul className="account-invitations">
            {invitations.map((invitation) => (
              <InvitationRow key={invitation.email} invitation={invitation} />
            ))}
          </ul>
        ) : (
          <div className="account-empty">
            <span className="account-empty-art" aria-hidden="true">
              <Icon name="users" />
            </span>
            <p>{t('account.noInvitations')}</p>
          </div>
        )}
      </section>
    </>
  )
}

function AccountContent() {
  const { t } = useI18n()
  const account = useAccount()
  return (
    <main className="host-main account-page">
      <header className="rise">
        <p className="eyebrow">{t('account.eyebrow')}</p>
        <h1 className="page-title">
          {t('account.titleLead')} <strong>{t('account.titleStrong')}</strong>
        </h1>
      </header>
      <div className="account-grid">
        <div className="account-col">
          <Profile account={account} />
          <Preferences />
        </div>
        <div className="account-col">
          <Invitations />
        </div>
      </div>
    </main>
  )
}

export default function AccountPage() {
  return (
    <HostShell>
      <HostAppBar />
      <AccountContent />
    </HostShell>
  )
}
