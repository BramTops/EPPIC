import { promises as fs } from 'node:fs'
import path from 'node:path'

import { assertBrowserImportAllowed } from '../build/browser-server-boundary.js'

const projectRoot = process.cwd()
const sourceRoot = path.join(projectRoot, 'src')
const importPattern = /(?:import|export)\s+(?:[^'";]+?\s+from\s+)?['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g

async function sourceFiles(directory: string): Promise<string[]> {
  const entries = await fs.readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(directory, entry.name)
      if (entry.isDirectory()) return sourceFiles(fullPath)
      return /\.(?:ts|tsx)$/.test(entry.name) ? [fullPath] : []
    }),
  )

  return nested.flat()
}

for (const importer of await sourceFiles(sourceRoot)) {
  const contents = await fs.readFile(importer, 'utf8')

  for (const match of contents.matchAll(importPattern)) {
    const source = match[1] ?? match[2]
    if (source) assertBrowserImportAllowed({ importer, projectRoot, source })
  }
}

for (const forbiddenImport of [
  '../api/events.ts',
  '../build/local-api-functions.ts',
  '../scripts/verify-functions.ts',
  '../server/env.ts',
]) {
  let rejectedForbiddenImport = false

  try {
    assertBrowserImportAllowed({
      importer: path.join(sourceRoot, 'boundary-probe.ts'),
      projectRoot,
      source: forbiddenImport,
    })
  } catch {
    rejectedForbiddenImport = true
  }

  if (!rejectedForbiddenImport) {
    throw new Error(`Browser boundary did not reject ${forbiddenImport}`)
  }
}

assertBrowserImportAllowed({
  importer: path.join(sourceRoot, 'boundary-probe.ts'),
  projectRoot,
  source: './lib/supabase.ts',
})

console.log('Browser/server import boundary verified.')
