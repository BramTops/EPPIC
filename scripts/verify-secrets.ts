import { promises as fs } from 'node:fs'
import path from 'node:path'

const projectRoot = process.cwd()
const ignoredDirectories = new Set(['.git', '.vercel', 'node_modules', 'supabase/.temp'])
const secretPatterns = [
  /sb_secret_[A-Za-z0-9_-]{10,}/,
  /SUPABASE_SECRET_KEY\s*=\s*[^<\s][^\r\n]*/,
]

async function filesIn(directory: string, relative = ''): Promise<string[]> {
  const entries = await fs.readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const relativePath = path.posix.join(relative.replaceAll('\\', '/'), entry.name)
      const fullPath = path.join(directory, entry.name)

      if (entry.name !== '.env.example' && (entry.name === '.env' || entry.name.startsWith('.env.'))) {
        return []
      }

      if (entry.isDirectory()) {
        if (ignoredDirectories.has(relativePath) || ignoredDirectories.has(entry.name)) return []
        return filesIn(fullPath, relativePath)
      }

      return [fullPath]
    }),
  )

  return nested.flat()
}

for (const file of await filesIn(projectRoot)) {
  let contents: string

  try {
    contents = await fs.readFile(file, 'utf8')
  } catch {
    continue
  }

  for (const pattern of secretPatterns) {
    if (pattern.test(contents)) {
      throw new Error(`Potential Supabase secret found in ${path.relative(projectRoot, file)}`)
    }
  }

  const configuredSecret = process.env.SUPABASE_SECRET_KEY
  if (configuredSecret && configuredSecret.length >= 8 && contents.includes(configuredSecret)) {
    throw new Error(`Configured server secret leaked into ${path.relative(projectRoot, file)}`)
  }
}

console.log('No server secret values found in repository or build output.')
