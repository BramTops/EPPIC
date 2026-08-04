import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

import { browserServerBoundary } from './build/browser-server-boundary.ts'
import { localApiFunctions } from './build/local-api-functions.ts'

export default defineConfig({
  plugins: [browserServerBoundary(), localApiFunctions(), react()],
})
