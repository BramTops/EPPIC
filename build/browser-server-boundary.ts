import path from 'node:path'

import type { Plugin } from 'vite'

type BoundaryInput = Readonly<{
  importer: string
  projectRoot?: string
  source: string
}>

function withoutQuery(value: string): string {
  return value.split('?', 1)[0] ?? value
}

function isWithin(directory: string, candidate: string): boolean {
  const relative = path.relative(directory, candidate)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

function resolveImport(source: string, importer: string, projectRoot: string): string | null {
  const cleanSource = withoutQuery(source)

  if (cleanSource === '/server' || cleanSource.startsWith('/server/')) {
    return path.resolve(projectRoot, cleanSource.slice(1))
  }

  if (path.isAbsolute(cleanSource)) {
    return path.resolve(cleanSource)
  }

  if (cleanSource.startsWith('.')) {
    return path.resolve(path.dirname(withoutQuery(importer)), cleanSource)
  }

  return null
}

export function assertBrowserImportAllowed({
  importer,
  projectRoot = process.cwd(),
  source,
}: BoundaryInput): void {
  const srcRoot = path.resolve(projectRoot, 'src')
  const cleanImporter = path.resolve(withoutQuery(importer))

  if (!isWithin(srcRoot, cleanImporter)) {
    return
  }

  const resolvedImport = resolveImport(source, cleanImporter, projectRoot)

  if (resolvedImport && !isWithin(srcRoot, resolvedImport)) {
    throw new Error(
      `Browser module ${path.relative(projectRoot, cleanImporter)} cannot import local code outside src/: ${source}.`,
    )
  }
}

export function browserServerBoundary(projectRoot = process.cwd()): Plugin {
  return {
    name: 'eppic-browser-server-boundary',
    enforce: 'pre',
    resolveId(source, importer) {
      if (importer) {
        assertBrowserImportAllowed({ importer, projectRoot, source })
      }

      return null
    },
  }
}
