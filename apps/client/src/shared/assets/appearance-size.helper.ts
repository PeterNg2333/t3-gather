import type { AppearanceManifest } from './appearance-package.dto.ts'

const APPEARANCE_SIZE = { min: 0.5, max: 3, initial: 1.5, step: 0.1 } as const
const SAMPLE = { side: 64, alpha: 16 } as const
const CONVERTED_PACKAGES: readonly string[] = [
  'original-avatar',
  'original-actions',
  'single-image',
  'action-sheet',
]

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

interface BodyFrame {
  image: CanvasImageSource
  crop: Rect
  lift: number
  standing: boolean
}

interface AppearanceBody {
  head: number
  foot: number
  widest: number
  tallest: number
}

const appearanceHeight = (tiles: number | undefined): number =>
  Math.min(APPEARANCE_SIZE.max, Math.max(APPEARANCE_SIZE.min, tiles ?? APPEARANCE_SIZE.initial))

const creatorHeight = ({
  source,
  packageId,
  displayHeightTiles,
}: Pick<AppearanceManifest, 'source' | 'packageId' | 'displayHeightTiles'>): number | undefined => {
  const fromCreator = source === 'personal' && !CONVERTED_PACKAGES.includes(packageId)
  return fromCreator && displayHeightTiles !== APPEARANCE_SIZE.initial
    ? displayHeightTiles
    : undefined
}

const opaqueBounds = (data: ArrayLike<number>, width: number, height: number): Rect | null => {
  let left = width
  let right = -1
  let top = height
  let bottom = -1
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] < SAMPLE.alpha) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  return right < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 }
}

const createSampler = (): ((image: CanvasImageSource, crop: Rect) => Rect | null) => {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas')
  const context = canvas?.getContext('2d', { willReadFrequently: true })
  return (image, crop) => {
    if (!canvas || !context) return { x: 0, y: 0, w: crop.w, h: crop.h }
    const scale = Math.min(1, SAMPLE.side / Math.max(crop.w, crop.h))
    const width = Math.max(1, Math.round(crop.w * scale))
    const height = Math.max(1, Math.round(crop.h * scale))
    canvas.width = width
    canvas.height = height
    context.imageSmoothingEnabled = false
    context.drawImage(image, crop.x, crop.y, crop.w, crop.h, 0, 0, width, height)
    const bounds = opaqueBounds(context.getImageData(0, 0, width, height).data, width, height)
    return (
      bounds && {
        x: (bounds.x * crop.w) / width,
        y: (bounds.y * crop.h) / height,
        w: (bounds.w * crop.w) / width,
        h: (bounds.h * crop.h) / height,
      }
    )
  }
}

const measureBody = (
  frames: readonly BodyFrame[],
  visible = createSampler(),
): AppearanceBody | null => {
  const body = { head: -Infinity, foot: Infinity, widest: 0, tallest: 0 }
  for (const { image, crop, lift, standing } of frames) {
    const bounds = visible(image, crop)
    if (!bounds) continue
    body.widest = Math.max(body.widest, bounds.w)
    body.tallest = Math.max(body.tallest, bounds.h)
    if (!standing) continue
    const head = lift + crop.h - bounds.y
    body.head = Math.max(body.head, head)
    body.foot = Math.min(body.foot, head - bounds.h)
  }
  return body.head > body.foot ? body : null
}

const wholeBody = ({ w, h }: { w: number; h: number }): AppearanceBody => ({
  head: h,
  foot: 0,
  widest: w,
  tallest: h,
})

const manifestFrames = (
  { clips, canvasSize }: AppearanceManifest,
  imageOf: (payloadId: string) => CanvasImageSource,
): BodyFrame[] => {
  const frames = new Map<string, BodyFrame>()
  for (const [action, directions] of Object.entries(clips))
    for (const clip of Object.values(directions)) {
      if (!('base' in clip)) continue
      for (const { payloadId, cropRect, sourceOffset } of [...clip.base, ...(clip.extra ?? [])])
        frames.set(`${action}:${payloadId}:${cropRect.x}:${cropRect.y}`, {
          image: imageOf(payloadId),
          crop: cropRect,
          lift: canvasSize.h - sourceOffset.y - cropRect.h,
          standing: action === 'idle',
        })
    }
  return [...frames.values()]
}

const appearanceScale = (
  { head, foot, widest, tallest }: AppearanceBody,
  tiles: number | undefined,
): number =>
  Math.min(
    appearanceHeight(tiles) / (head - foot),
    APPEARANCE_SIZE.max / widest,
    APPEARANCE_SIZE.max / tallest,
  )

export {
  APPEARANCE_SIZE,
  appearanceHeight,
  appearanceScale,
  creatorHeight,
  manifestFrames,
  measureBody,
  opaqueBounds,
  wholeBody,
}
export type { AppearanceBody, BodyFrame }
