export function readBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization')

  if (!header) return null

  const [scheme, token, ...rest] = header.trim().split(/\s+/)
  if (scheme?.toLowerCase() !== 'bearer' || !token || rest.length > 0) return null

  return token
}
