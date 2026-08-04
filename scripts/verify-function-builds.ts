import path from 'node:path'

import { build } from 'esbuild'

const projectRoot = process.cwd()
const endpointFiles = ['events', 'photos', 'join', 'uploads', 'show'].map((endpoint) =>
  path.join(projectRoot, 'api', `${endpoint}.ts`),
)

const result = await build({
  bundle: true,
  entryPoints: endpointFiles,
  format: 'esm',
  logLevel: 'silent',
  metafile: true,
  outdir: 'function-build-check',
  platform: 'node',
  target: 'node22',
  write: false,
})

const entryOutputs = Object.values(result.metafile.outputs).filter((output) => output.entryPoint)

if (entryOutputs.length !== endpointFiles.length) {
  throw new Error(`Expected ${endpointFiles.length} Function bundles, built ${entryOutputs.length}`)
}

console.log('All five Vercel Function entry points bundle for the Node runtime.')
