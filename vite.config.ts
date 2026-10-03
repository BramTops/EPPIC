import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

import { localApiFunctions } from './build/local-api-functions.js'

export default defineConfig(({ command, mode }) => {
  // The local API handlers read server-only values (SUPABASE_SECRET_KEY etc.)
  // from .env.local; Vite only exposes VITE_* values to the browser bundle.
  if (command === 'serve') Object.assign(process.env, loadEnv(mode, process.cwd(), ''))

  return {
    plugins: [localApiFunctions(), react()],
  }
})
