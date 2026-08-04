export type SmokeRoute = Readonly<{
  eyebrow: string
  heading: string
  message: string
}>

const fallbackRoute: SmokeRoute = {
  eyebrow: 'M1 · Foundation',
  heading: 'EPPIC shell is ready',
  message: 'This route is reserved for a later milestone. The SPA fallback is working.',
}

export function getSmokeRoute(pathname: string): SmokeRoute {
  if (pathname === '/') {
    return {
      eyebrow: 'Shared moments, one screen',
      heading: 'Photos from everyone. Together, while it happens.',
      message:
        'EPPIC is preparing a private party-photo experience for small, trusted groups.',
    }
  }

  if (pathname === '/join') {
    return {
      eyebrow: 'Guest route placeholder',
      heading: 'Join foundation is ready',
      message: 'Guest token resolution and uploads arrive in M3.',
    }
  }

  if (pathname === '/show') {
    return {
      eyebrow: 'Display route placeholder',
      heading: 'Show foundation is ready',
      message: 'Slideshow behavior arrives in M4.',
    }
  }

  if (pathname === '/auth/callback') {
    return {
      eyebrow: 'Auth redirect placeholder',
      heading: 'Redirect foundation is ready',
      message: 'Host authentication flows arrive in M2.',
    }
  }

  if (pathname === '/host' || pathname.startsWith('/host/')) {
    return {
      eyebrow: 'Host route placeholder',
      heading: 'Host foundation is ready',
      message: 'Sign-in and event management arrive in M2.',
    }
  }

  return fallbackRoute
}
