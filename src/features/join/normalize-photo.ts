const MAX_SOURCE_BYTES = 20 * 1024 * 1024
export const MAX_NORMALIZED_BYTES = 5 * 1024 * 1024
const MAX_LONGEST_SIDE = 2560
const SUPPORTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

export type NormalizedPhoto = Readonly<{
  blob: Blob
  height: number
  width: number
}>

export class PhotoProcessingError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PhotoProcessingError'
  }
}

export function calculateNormalizedDimensions(
  sourceWidth: number,
  sourceHeight: number,
): Readonly<{ height: number; width: number }> {
  if (
    !Number.isFinite(sourceWidth) ||
    !Number.isFinite(sourceHeight) ||
    sourceWidth < 1 ||
    sourceHeight < 1
  ) {
    throw new PhotoProcessingError('This photo has invalid dimensions.')
  }

  const scale = Math.min(1, MAX_LONGEST_SIDE / Math.max(sourceWidth, sourceHeight))
  return {
    height: Math.max(1, Math.round(sourceHeight * scale)),
    width: Math.max(1, Math.round(sourceWidth * scale)),
  }
}

function decodeImage(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new PhotoProcessingError('This photo could not be opened.'))
    image.src = objectUrl
  })
}

function encodeWebp(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob || blob.type !== 'image/webp') {
          reject(new PhotoProcessingError('This browser could not create a WebP photo.'))
          return
        }
        resolve(blob)
      },
      'image/webp',
      0.82,
    )
  })
}

export async function normalizePhoto(file: File): Promise<NormalizedPhoto> {
  if (!SUPPORTED_TYPES.has(file.type)) {
    throw new PhotoProcessingError('Choose a JPEG, PNG, or WebP photo.')
  }
  if (file.size < 1 || file.size > MAX_SOURCE_BYTES) {
    throw new PhotoProcessingError('Choose a photo smaller than 20 MB.')
  }

  const objectUrl = URL.createObjectURL(file)
  let canvas: HTMLCanvasElement | undefined

  try {
    const image = await decodeImage(objectUrl)
    const { height, width } = calculateNormalizedDimensions(
      image.naturalWidth,
      image.naturalHeight,
    )

    canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new PhotoProcessingError('This browser could not process the photo.')

    context.drawImage(image, 0, 0, width, height)
    const blob = await encodeWebp(canvas)
    if (blob.size < 1 || blob.size > MAX_NORMALIZED_BYTES) {
      throw new PhotoProcessingError('The processed photo is still too large. Choose another photo.')
    }

    return { blob, height, width }
  } finally {
    URL.revokeObjectURL(objectUrl)
    if (canvas) {
      canvas.width = 0
      canvas.height = 0
    }
  }
}
