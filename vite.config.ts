import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

import { browserServerBoundary } from './build/browser-server-boundary.js'
import { localApiFunctions } from './build/local-api-functions.js'

const localApiEnvironmentNames = ['SUPABASE_SECRET_KEY', 'SUPABASE_URL', 'VITE_APP_ORIGIN'] as const

function loadLocalApiEnvironment(mode: string): void {
  const inherited = new Map(
    localApiEnvironmentNames.map((name) => [name, process.env[name]]),
  )

  for (const name of localApiEnvironmentNames) delete process.env[name]

  const fileEnvironment = loadEnv(mode, process.cwd(), [...localApiEnvironmentNames])

  for (const name of localApiEnvironmentNames) {
    const value = fileEnvironment[name] ?? inherited.get(name)
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
}

export default defineConfig(({ command, mode }) => {
  if (command === 'serve') loadLocalApiEnvironment(mode)

  return {
    plugins: [browserServerBoundary(), localApiFunctions(), react()],
  }
})
