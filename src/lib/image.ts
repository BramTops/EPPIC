import { LIMITS, PHOTO_BOX, THUMB_BOX, fitWithin } from '../../shared/rules'

// One browser path normalizes every photo: decode (honoring EXIF
// orientation), fit the 3840×2160 box, encode WebP q82, and derive a 480 px
// q75 thumbnail plus a 64-bit difference hash for near-duplicate grouping.
// Redrawing through canvas also strips all source metadata.

export type PhotoErrorReason = 'type' | 'size' | 'decode' | 'pixels' | 'encode'

export class PhotoError extends Error {
  constructor(readonly reason: PhotoErrorReason) {
    super(`photo_${reason}`)
  }
}

export type NormalizedPhoto = Readonly<{ full: Blob; thumb: Blob; phash: string }>

const SUPPORTED = /^image\/(jpeg|png|webp|heic|heif)$/
const HEIC = /\.(heic|heif)$/i

function isHeic(file: File): boolean {
  return /heic|heif/.test(file.type) || HEIC.test(file.name)
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  const image = new Image()
  image.src = url
  return image
    .decode()
    .then(() => image)
    .finally(() => URL.revokeObjectURL(url))
}

type Source = Readonly<{ source: CanvasImageSource; width: number; height: number; close?: () => void }>

async function decode(file: File): Promise<Source> {
  try {
    const image = await loadImage(file)
    return { source: image, width: image.naturalWidth, height: image.naturalHeight }
  } catch {
    // Safari decodes HEIC natively; elsewhere a WASM decoder is loaded only
    // when such a file is actually chosen (it is a multi-megabyte chunk).
    if (!isHeic(file)) throw new PhotoError('decode')
    try {
      const { heicTo } = await import('heic-to')
      const bitmap = await heicTo({ blob: file, type: 'bitmap' })
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() }
    } catch {
      throw new PhotoError('decode')
    }
  }
}

function draw(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new PhotoError('encode')
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, width, height)
  return canvas
}

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      // Some browsers silently fall back to PNG when WebP encoding is unsupported.
      (blob) => (blob?.type === 'image/webp' ? resolve(blob) : reject(new PhotoError('encode'))),
      'image/webp',
      quality,
    ),
  )
}

/** dHash: compare horizontally adjacent pixels of a 9×8 grayscale reduction. */
export function differenceHash(canvas: HTMLCanvasElement): string {
  const small = draw(canvas, 9, 8)
  const pixels = small.getContext('2d')!.getImageData(0, 0, 9, 8).data
  let bits = 0n
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const luma = (offset: number) => pixels[offset]! * 0.299 + pixels[offset + 1]! * 0.587 + pixels[offset + 2]! * 0.114
      const left = (y * 9 + x) * 4
      bits = (bits << 1n) | (luma(left) > luma(left + 4) ? 1n : 0n)
    }
  }
  return bits.toString(16).padStart(16, '0')
}

const release = (...canvases: HTMLCanvasElement[]) => canvases.forEach((canvas) => (canvas.width = canvas.height = 0))

export async function normalizePhoto(file: File): Promise<NormalizedPhoto> {
  if (!SUPPORTED.test(file.type) && !HEIC.test(file.name)) throw new PhotoError('type')
  if (file.size < 1 || file.size > LIMITS.sourceBytes) throw new PhotoError('size')

  const decoded = await decode(file)
  try {
    if (decoded.width * decoded.height > LIMITS.sourcePixels) throw new PhotoError('pixels')
    const fullSize = fitWithin(decoded.width, decoded.height, PHOTO_BOX)
    const fullCanvas = draw(decoded.source, fullSize.width, fullSize.height)
    const thumbSize = fitWithin(fullSize.width, fullSize.height, THUMB_BOX)
    const thumbCanvas = draw(fullCanvas, thumbSize.width, thumbSize.height)
    try {
      const [full, thumb] = await Promise.all([encode(fullCanvas, PHOTO_BOX.quality), encode(thumbCanvas, THUMB_BOX.quality)])
      if (full.size > LIMITS.photoBytes) throw new PhotoError('size')
      return { full, thumb, phash: differenceHash(thumbCanvas) }
    } finally {
      release(fullCanvas, thumbCanvas)
    }
  } finally {
    decoded.close?.()
  }
}
