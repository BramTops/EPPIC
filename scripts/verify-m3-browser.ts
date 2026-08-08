import { createServer } from 'vite'

type CalculateNormalizedDimensions = (
  sourceWidth: number,
  sourceHeight: number,
) => Readonly<{ height: number; width: number }>

type PhotoProcessingErrorConstructor = new (message: string) => Error

const server = await createServer({
  appType: 'custom',
  logLevel: 'silent',
  server: { middlewareMode: true },
})

const normalizationModule = (await server.ssrLoadModule(
  '/src/features/join/normalize-photo.ts',
)) as {
  calculateNormalizedDimensions: CalculateNormalizedDimensions
  PhotoProcessingError: PhotoProcessingErrorConstructor
}
const { calculateNormalizedDimensions, PhotoProcessingError } = normalizationModule

function expectDimensions(
  sourceWidth: number,
  sourceHeight: number,
  expectedWidth: number,
  expectedHeight: number,
): void {
  const dimensions = calculateNormalizedDimensions(sourceWidth, sourceHeight)
  if (dimensions.width !== expectedWidth || dimensions.height !== expectedHeight) {
    throw new Error(
      `${sourceWidth}x${sourceHeight} normalized to ${dimensions.width}x${dimensions.height}`,
    )
  }
}

function expectInvalidDimensions(sourceWidth: number, sourceHeight: number): void {
  try {
    calculateNormalizedDimensions(sourceWidth, sourceHeight)
  } catch (error) {
    if (error instanceof PhotoProcessingError) return
    throw error
  }

  throw new Error(`${sourceWidth}x${sourceHeight} should be rejected`)
}

try {
  expectDimensions(800, 600, 800, 600)
  expectDimensions(4000, 3000, 2560, 1920)
  expectDimensions(3000, 4000, 1920, 2560)
  expectDimensions(1, 10_000, 1, 2560)

  expectInvalidDimensions(0, 600)
  expectInvalidDimensions(800, Number.NaN)
} finally {
  await server.close()
}

console.log('M3 browser normalization dimensions preserve aspect ratio and enforce valid inputs.')
