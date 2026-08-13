import { readBearerToken } from '../server/authorization.js'
import {
  checkOrigin,
  validateCapabilityToken,
  validateUuid,
} from '../server/request.js'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

const validToken = 'a'.repeat(43)
const validUuid = '00000000-0000-4000-8000-000000000000'

assert(
  readBearerToken(new Request('http://localhost')) === null,
  'Missing bearer header must not authenticate',
)
assert(
  readBearerToken(new Request('http://localhost', { headers: { authorization: 'Bearer abc' } })) ===
    'abc',
  'Bearer token should be read case-insensitively',
)
assert(
  readBearerToken(
    new Request('http://localhost', { headers: { authorization: 'bearer abc' } }),
  ) === 'abc',
  'Lowercase bearer scheme should be accepted',
)
for (const authorization of ['Basic abc', 'Bearer', 'Bearer abc extra', 'Bearer   ']) {
  assert(
    readBearerToken(new Request('http://localhost', { headers: { authorization } })) === null,
    `Malformed authorization header should not authenticate: ${authorization}`,
  )
}

assert('value' in validateCapabilityToken(validToken), '43-character capability token is valid')
assert(
  'message' in validateCapabilityToken('wrong-token'),
  'Malformed capability token must be rejected before data access',
)
assert('value' in validateUuid(validUuid, 'event id'), 'Valid UUID should be accepted')
assert(
  'message' in validateUuid('not-an-id', 'event id'),
  'Malformed UUID must be rejected before data access',
)

assert(
  checkOrigin(new Request('http://localhost'), 'http://localhost'),
  'Missing origin is allowed',
)
assert(
  checkOrigin(
    new Request('http://localhost', { headers: { origin: 'http://localhost' } }),
    'http://localhost',
  ),
  'Configured origin should be allowed',
)
assert(
  !checkOrigin(
    new Request('http://localhost', { headers: { origin: 'https://evil.example' } }),
    'http://localhost',
  ),
  'Unexpected origin must be rejected',
)

console.log('Authorization parsing, capability validation, UUID validation, and origin checks passed.')
