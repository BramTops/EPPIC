import { SpeedInsights } from '@vercel/speed-insights/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App, withoutSecrets } from './app/App'
import { validateBrowserEnvironment } from './config/browser-env'
import { initSentry } from './lib/sentry'
import '@fontsource-variable/plus-jakarta-sans'
import './styles.css'

initSentry(validateBrowserEnvironment().value?.sentryDsn ?? null)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <SpeedInsights beforeSend={withoutSecrets} />
  </StrictMode>,
)
