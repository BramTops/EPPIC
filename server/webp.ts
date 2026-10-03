import sharp from 'sharp'

// Inspect the container before decoding: only still, metadata-free WebP is
// allowed, and the canvas must agree with the encoded pixel dimensions.

const ALLOWED_CHUNKS = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ICCP'])

export type WebpInfo = Readonly<{ width: number; height: number }>

function fourcc(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4))
}

/** Returns dimensions for a still, metadata-free WebP, or null. */
export function inspectWebp(bytes: Uint8Array): WebpInfo | null {
  try {
    return parse(bytes)
  } catch {
    // Truncated chunks make DataView reads throw; treat them as invalid.
    return null
  }
}

function parse(bytes: Uint8Array): WebpInfo | null {
  if (bytes.length < 30 || fourcc(bytes, 0) !== 'RIFF' || fourcc(bytes, 8) !== 'WEBP') return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(4, true) + 8 !== bytes.length) return null

  let canvas: WebpInfo | null = null
  let pixels: WebpInfo | null = null
  const seen = new Set<string>()
  let offset = 12
  while (offset + 8 <= bytes.length) {
    const id = fourcc(bytes, offset)
    const size = view.getUint32(offset + 4, true)
    const payload = offset + 8
    if (!ALLOWED_CHUNKS.has(id) || seen.has(id) || payload + size > bytes.length) return null
    seen.add(id)

    if (id === 'VP8X') {
      // Only ICC/alpha flags are allowed; reject animation, EXIF/XMP and reserved bits.
      if (size !== 10 || offset !== 12 || (bytes[payload]! & ~0x30) !== 0) return null
      const uint24 = (at: number) => bytes[at]! | (bytes[at + 1]! << 8) | (bytes[at + 2]! << 16)
      canvas = {
        width: 1 + uint24(payload + 4),
        height: 1 + uint24(payload + 7),
      }
    } else if (id === 'VP8 ') {
      if (pixels || size < 10) return null
      if (bytes[payload + 3] !== 0x9d || bytes[payload + 4] !== 0x01 || bytes[payload + 5] !== 0x2a) return null
      pixels = {
        width: view.getUint16(payload + 6, true) & 0x3fff,
        height: view.getUint16(payload + 8, true) & 0x3fff,
      }
    } else if (id === 'VP8L') {
      if (pixels || size < 5) return null
      if (bytes[payload] !== 0x2f) return null
      const bits = view.getUint32(payload + 1, true)
      if (bits >>> 29 !== 0) return null
      pixels = { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) }
    } else if (size === 0) {
      return null
    }
    offset = payload + size + (size % 2)
  }

  if (offset !== bytes.length || !pixels || pixels.width < 1 || pixels.height < 1) return null
  if (canvas && (canvas.width !== pixels.width || canvas.height !== pixels.height)) return null
  return pixels
}

export type ValidatedWebp = WebpInfo & Readonly<{ phash: string | null }>

/** Fully decode within bounded dimensions; hashes come from authoritative pixels. */
export async function validateWebp(
  bytes: Uint8Array,
  box: Readonly<{ width: number; height: number }>,
  fingerprint = false,
): Promise<ValidatedWebp | null> {
  const dimensions = inspectWebp(bytes)
  if (!dimensions || dimensions.width > box.width || dimensions.height > box.height) return null
  try {
    const decoded = await sharp(bytes, { limitInputPixels: box.width * box.height, failOn: 'warning' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    if (decoded.info.width !== dimensions.width || decoded.info.height !== dimensions.height) return null
    let phash: string | null = null
    if (fingerprint) {
      const gray = await sharp(decoded.data, {
        raw: { width: decoded.info.width, height: decoded.info.height, channels: decoded.info.channels },
      })
        .resize(9, 8, { fit: 'fill' })
        .greyscale()
        .raw()
        .toBuffer()
      let bits = 0n
      for (let y = 0; y < 8; y += 1) {
        for (let x = 0; x < 8; x += 1) bits = (bits << 1n) | (gray[y * 9 + x]! > gray[y * 9 + x + 1]! ? 1n : 0n)
      }
      phash = BigInt.asIntN(64, bits).toString()
    }
    return { ...dimensions, phash }
  } catch {
    return null
  }
}
