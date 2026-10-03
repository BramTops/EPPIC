import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

import { build } from 'esbuild'

type Api = { api: { photos: { moderate: (event: string, ids: readonly string[], action: string, keepalive?: boolean) => Promise<{ changed: number }> } } }
type Upload = { uploadPhoto: (target: { token: string; guestId: string }, photo: { full: Blob; thumb: Blob; phash: string }, progress: (phase: string, fraction: number) => void, signal?: AbortSignal) => Promise<{ photoId: string; status: string }> }

// Bundle the browser entry in memory, intercepting provider imports and every transport.
// No real browser settings, credentials, network requests or files are used.
async function browserModule<T>(entry: string, globals: Record<string, unknown>): Promise<T> {
  const output = await build({
    entryPoints: [entry], bundle: true, write: false, platform: 'browser', format: 'cjs',
    plugins: [{
      name: 'test-providers',
      setup(builder) {
        builder.onResolve({ filter: /\/(supabase|browser-env)$/ }, ({ path }) => ({ path, namespace: 'test-provider' }))
        builder.onLoad({ filter: /./, namespace: 'test-provider' }, ({ path }) => ({
          contents: path.endsWith('/supabase')
            ? 'export const getBrowserSupabaseClient = () => ({ auth: globalThis.__auth })'
            : 'export const getBrowserEnvironment = () => ({ supabasePublishableKey: "test-publishable" })',
        }))
      },
    }],
  })
  const module = { exports: {} }
  runInNewContext(output.outputFiles[0]!.text, {
    module, Headers, AbortSignal, Blob, FormData, DOMException,
    crypto: { randomUUID },
    __auth: {
      getSession: async () => ({ data: { session: { access_token: 'test-token' } } }),
      refreshSession: async () => ({ data: { session: { access_token: 'refreshed-token' } } }),
    },
    setTimeout: (callback: () => void) => { queueMicrotask(callback); return 1 },
    clearTimeout: () => undefined,
    ...globals,
  })
  return module.exports as T
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

test('bulk moderation respects 200-ID API batches and sums actual changes', async () => {
  const calls: { ids: string[]; keepalive?: boolean }[] = []
  const { api } = await browserModule<Api>('src/lib/api.ts', {
    fetch: async (_url: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body)) as { ids: string[] }
      calls.push({ ids: body.ids, keepalive: options.keepalive })
      return json({ changed: body.ids.length - 1 })
    },
  })
  const ids = Array.from({ length: 450 }, () => randomUUID())
  assert.equal((await api.photos.moderate(randomUUID(), ids, 'accept')).changed, 447)
  assert.deepEqual(calls.map((call) => call.ids.length), [200, 200, 50])
  assert.deepEqual(calls.flatMap((call) => call.ids), ids)
  calls.length = 0
  await api.photos.moderate(randomUUID(), ids.slice(0, 201), 'delete', true)
  assert.deepEqual(calls.map((call) => call.ids.length), [200, 1])
  assert.ok(calls.every((call) => call.keepalive))
})

test('moderation stops on a failed batch and does not conceal partial failure', async () => {
  let calls = 0
  const { api } = await browserModule<Api>('src/lib/api.ts', {
    fetch: async () => ++calls === 2
      ? json({ error: { code: 'forbidden', message: 'Denied' } }, 403)
      : json({ changed: 200 }),
  })
  await assert.rejects(api.photos.moderate(randomUUID(), Array.from({ length: 600 }, () => randomUUID()), 'reject'), { code: 'forbidden' })
  assert.equal(calls, 2)
})

test('host request refreshes an expired token once and uses the new token', async () => {
  const tokens: (string | null)[] = []
  const { api } = await browserModule<Api>('src/lib/api.ts', {
    fetch: async (_url: string, options: RequestInit) => {
      tokens.push(new Headers(options.headers).get('authorization'))
      return tokens.length === 1 ? json({ error: { code: 'unauthorized' } }, 401) : json({ changed: 1 })
    },
  })
  assert.equal((await api.photos.moderate(randomUUID(), [randomUUID()], 'accept')).changed, 1)
  assert.deepEqual(tokens, ['Bearer test-token', 'Bearer refreshed-token'])
})

class StorageRequest {
  static sent: StorageRequest[] = []
  static transfer: (request: StorageRequest) => void = () => undefined
  timeout = 0
  status = 200
  responseText = ''
  url = ''
  upload: { onprogress?: (event: { lengthComputable: boolean; loaded: number; total: number }) => void } = {}
  onload?: () => void
  onerror?: () => void
  ontimeout?: () => void
  onabort?: () => void
  open(_method: string, url: string) { this.url = url }
  setRequestHeader() {}
  send() { StorageRequest.sent.push(this); queueMicrotask(() => StorageRequest.transfer(this)) }
  abort() { this.onabort?.() }
}

const photo = { full: new Blob(['full'], { type: 'image/webp' }), thumb: new Blob(['thumb'], { type: 'image/webp' }), phash: '0000000000000000' }
const target = { token: 'test-event-token', guestId: randomUUID() }
const reservation = { photoId: randomUUID(), uploadUrl: 'https://storage.invalid/full', thumbUploadUrl: 'https://storage.invalid/thumb' }

test('storage timeouts retry finitely, then abandon the reservation', async () => {
  const actions: string[] = []
  StorageRequest.sent = []
  StorageRequest.transfer = (request) => request.ontimeout?.()
  const { uploadPhoto } = await browserModule<Upload>('src/lib/upload.ts', {
    XMLHttpRequest: StorageRequest,
    fetch: async (_url: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body)) as { action: string }
      actions.push(body.action)
      return json(body.action === 'reserve' ? reservation : { ok: true })
    },
  })
  await assert.rejects(uploadPhoto(target, photo, () => undefined), { code: 'network_error' })
  assert.equal(StorageRequest.sent.length, 3)
  assert.ok(StorageRequest.sent.every((request) => request.timeout === 120_000))
  assert.deepEqual(actions, ['reserve', 'abandon'])
})

test('retries preserve reservation identity and monotonic upload progress', async () => {
  const actions: { action: string; submissionId?: string; photoId?: string }[] = []
  const progress: number[] = []
  let fullTransfers = 0
  StorageRequest.sent = []
  StorageRequest.transfer = (request) => {
    if (request.url.endsWith('/full')) {
      fullTransfers += 1
      request.upload.onprogress?.({ lengthComputable: true, loaded: fullTransfers === 1 ? 80 : 20, total: 100 })
      if (fullTransfers === 1) return request.ontimeout?.()
      request.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 })
    }
    request.onload?.()
  }
  const { uploadPhoto } = await browserModule<Upload>('src/lib/upload.ts', {
    XMLHttpRequest: StorageRequest,
    fetch: async (_url: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body)) as typeof actions[number]
      actions.push(body)
      if (actions.length === 1) return json({ error: { code: 'internal_error' } }, 503)
      return json(body.action === 'reserve' ? reservation : { status: 'accepted' })
    },
  })
  assert.equal((await uploadPhoto(target, photo, (phase, value) => { if (phase === 'uploading') progress.push(value) })).photoId, reservation.photoId)
  assert.equal(actions[0]?.submissionId, actions[1]?.submissionId)
  assert.equal(actions.at(-1)?.photoId, reservation.photoId)
  assert.ok(progress.every((value, index) => index === 0 || value >= progress[index - 1]!))
  assert.equal(progress.at(-1), 1)
  assert.ok(!actions.some((action) => action.action === 'abandon'))
})

test('leaving an upload aborts its storage transfer without retry and releases its slot', async () => {
  const actions: string[] = []
  let transferStarted!: () => void
  const started = new Promise<void>((resolve) => { transferStarted = resolve })
  StorageRequest.sent = []
  StorageRequest.transfer = () => transferStarted()
  const { uploadPhoto } = await browserModule<Upload>('src/lib/upload.ts', {
    XMLHttpRequest: StorageRequest,
    fetch: async (_url: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body)) as { action: string }
      actions.push(body.action)
      return json(body.action === 'reserve' ? reservation : { ok: true })
    },
  })
  const controller = new AbortController()
  const result = uploadPhoto(target, photo, () => undefined, controller.signal)
  await started
  controller.abort()
  await assert.rejects(result, { name: 'AbortError' })
  assert.equal(StorageRequest.sent.length, 1)
  assert.deepEqual(actions, ['reserve', 'abandon'])
})
