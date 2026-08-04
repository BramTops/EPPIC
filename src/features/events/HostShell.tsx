import type { ReactNode } from 'react'

import { useAuth } from '../auth/AuthProvider'

export function HostShell({ children }: Readonly<{ children: ReactNode }>) {
  const { session, signOut } = useAuth()

  return (
    <div className="host-shell">
      <header className="site-header host-header">
        <a className="brand" href="/" aria-label="EPPIC home">
          <span className="brand-mark" aria-hidden="true">
            E
          </span>
          <span>EPPIC</span>
        </a>
        <div className="host-account">
          <span>{session?.user.email}</span>
          <button
            type="button"
            className="text-button"
            onClick={async () => {
              await signOut()
              window.location.replace('/host/sign-in')
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      {children}
    </div>
  )
}
