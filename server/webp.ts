// Authoritative check of browser-normalized uploads. Parsing the RIFF
// container is enough to prove the file is a still WebP of the claimed size
// without source metadata; a full pixel decode would need a native image
// library in every Function for little extra assurance at beta scale.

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

  let info: WebpInfo | null = null
  let offset = 12
  while (offset + 8 <= bytes.length) {
    const id = fourcc(bytes, offset)
    const size = view.getUint32(offset + 4, true)
    const payload = offset + 8
    if (!ALLOWED_CHUNKS.has(id) || payload + size > bytes.length) return null

    if (id === 'VP8X') {
      // Reject EXIF (0x08), XMP (0x04) and animation (0x02) flags outright.
      if ((bytes[payload]! & 0x0e) !== 0) return null
      info = {
        width: 1 + (view.getUint32(payload + 4, true) & 0xffffff),
        height: 1 + (view.getUint32(payload + 7, true) & 0xffffff),
      }
    } else if (id === 'VP8 ' && !info) {
      if (bytes[payload + 3] !== 0x9d || bytes[payload + 4] !== 0x01 || bytes[payload + 5] !== 0x2a) return null
      info = {
        width: view.getUint16(payload + 6, true) & 0x3fff,
        height: view.getUint16(payload + 8, true) & 0x3fff,
      }
    } else if (id === 'VP8L' && !info) {
      if (bytes[payload] !== 0x2f) return null
      const bits = view.getUint32(payload + 1, true)
      info = { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) }
    }
    offset = payload + size + (size % 2)
  }

  return info && info.width > 0 && info.height > 0 ? info : null
}
