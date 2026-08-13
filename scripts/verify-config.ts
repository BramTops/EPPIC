import { promises as fs } from 'node:fs'
import path from 'node:path'

import { parse } from 'smol-toml'

const projectRoot = process.cwd()
const apiEndpoints = ['events', 'photos', 'join', 'uploads', 'show'] as const

const vercelConfig = JSON.parse(
  await fs.readFile(path.join(projectRoot, 'vercel.json'), 'utf8'),
) as {
  functions?: Record<string, { regions?: string[] }>
  regions?: string[]
  rewrites?: Array<{ destination?: string; source?: string }>
}

if (vercelConfig.regions?.length !== 1 || vercelConfig.regions[0] !== 'fra1') {
  throw new Error('Vercel project region must be exactly fra1')
}

const functionConfig = vercelConfig.functions?.['api/*.ts']
if (functionConfig?.regions?.length !== 1 || functionConfig.regions[0] !== 'fra1') {
  throw new Error('Root TypeScript API Functions must be placed in fra1')
}

const spaRewrite = vercelConfig.rewrites?.find((rewrite) => rewrite.destination === '/index.html')
if (!spaRewrite?.source?.includes('(?!api/)')) {
  throw new Error('SPA fallback must explicitly exclude /api/*')
}

const spaPattern = new RegExp(`^${spaRewrite.source}$`)
for (const spaPath of ['/', '/join', '/show', '/host/events', '/auth/callback']) {
  if (!spaPattern.test(spaPath)) {
    throw new Error(`SPA fallback does not match required route: ${spaPath}`)
  }
}

for (const apiPath of ['/api/events', '/api/not-a-function']) {
  if (spaPattern.test(apiPath)) {
    throw new Error(`SPA fallback captures API route: ${apiPath}`)
  }
}

for (const endpoint of apiEndpoints) {
  await fs.access(path.join(projectRoot, 'api', `${endpoint}.ts`))
}

const supabaseConfig = await fs.readFile(path.join(projectRoot, 'supabase', 'config.toml'), 'utf8')
const parsedSupabaseConfig = parse(supabaseConfig) as {
  auth?: {
    enable_signup?: unknown
    email?: {
      enable_signup?: unknown
    }
  }
  storage?: {
    buckets?: Record<
      string,
      { allowed_mime_types?: unknown; file_size_limit?: unknown; public?: unknown }
    >
  }
}
const photoBucket = parsedSupabaseConfig.storage?.buckets?.['event-photos']

if (
  parsedSupabaseConfig.auth?.enable_signup !== false ||
  parsedSupabaseConfig.auth?.email?.enable_signup !== false
) {
  throw new Error('Supabase Auth public signup must be disabled for the invite-only beta')
}

if (
  photoBucket?.public !== false ||
  photoBucket.file_size_limit !== '5MiB' ||
  !Array.isArray(photoBucket.allowed_mime_types) ||
  photoBucket.allowed_mime_types.length !== 1 ||
  photoBucket.allowed_mime_types[0] !== 'image/webp'
) {
  throw new Error('Supabase event-photos bucket must be private, WebP-only, and limited to 5MiB')
}

const migrationDirectory = path.join(projectRoot, 'supabase', 'migrations')
const migrations = await fs.readdir(migrationDirectory)
const migrationContents = await Promise.all(
  migrations.filter((file) => file.endsWith('.sql')).map((file) => fs.readFile(path.join(migrationDirectory, file), 'utf8')),
)
const migrationSql = migrationContents.join('\n').toLowerCase()

for (const role of ['anon', 'authenticated']) {
  if (!migrationSql.includes(role)) {
    throw new Error(`Foundation migration does not address the ${role} role`)
  }
}

if (!migrationSql.includes('alter default privileges') || !migrationSql.includes('revoke')) {
  throw new Error('Foundation migration does not establish private default privileges')
}

if (!migrationSql.includes('service_role')) {
  throw new Error('Foundation migration does not make server-role grants explicit')
}

const photoMigrationName = migrations.find((file) => file.endsWith('_browser_upload_photos.sql'))
if (!photoMigrationName) {
  throw new Error('M3 browser upload photos migration is missing')
}

const photoMigrationSql = (
  await fs.readFile(path.join(migrationDirectory, photoMigrationName), 'utf8')
).toLowerCase()

for (const contract of [
  'create table public.photos',
  'references public.events (id) on delete restrict',
  'constraint photos_object_path_unique unique (object_path)',
  "check (object_path = 'events/' || event_id::text || '/' || id::text || '.webp')",
  "check (status in ('reserved', 'pending', 'accepted', 'rejected', 'deleted'))",
  'and width is not null',
  'and height is not null',
  'and byte_size is not null',
  'and width between 1 and 2560',
  'and height between 1 and 2560',
  'and byte_size between 1 and 5242880',
  'create index photos_event_id_created_at_idx',
  'revoke all on table public.photos from anon, authenticated, service_role',
  'grant select, insert, update on table public.photos to service_role',
  'alter table public.photos enable row level security',
  'create function public.finalize_photo_reservation',
  "and events.status = 'live'",
  'for update',
  "and photos.status = 'reserved'",
  'revoke all on function public.finalize_photo_reservation',
  'grant execute on function public.finalize_photo_reservation',
]) {
  if (!photoMigrationSql.includes(contract)) {
    throw new Error(`M3 photos migration contract missing: ${contract}`)
  }
}

const supabaseReadme = (
  await fs.readFile(path.join(projectRoot, 'supabase', 'README.md'), 'utf8')
).toLowerCase()

for (const convention of [
  'enable row level security',
  'create no policies',
  'from anon, authenticated',
  'to service_role',
]) {
  if (!supabaseReadme.includes(convention)) {
    throw new Error(`Server-only table convention missing: ${convention}`)
  }
}

console.log(
  'Vercel routing, Functions, Supabase foundation, and the M3 photos schema contract verified.',
)
