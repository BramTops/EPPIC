import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

import { browserServerBoundary } from './build/browser-server-boundary.js'
import { localApiFunctions } from './build/local-api-functions.js'

export default defineConfig({
  plugins: [browserServerBoundary(), localApiFunctions(), react()],
})
