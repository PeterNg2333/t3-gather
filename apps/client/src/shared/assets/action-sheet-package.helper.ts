import { validateAppearanceManifest, type AppearanceManifest } from './appearance-package.dto.ts'
import { staticAppearancePackage } from './static-appearance.helper.ts'

const ACTION_ROWS = ['idle', 'walk', 'interact', 'farm', 'celebrate'] as const
const FRAME_SIZE = 64

const thumbnailFrom = async (source: Blob): Promise<Blob> => {
  const bitmap = await createImageBitmap(source)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = FRAME_SIZE
    canvas.height = FRAME_SIZE
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Action thumbnail conversion is unavailable.')
    context.drawImage(bitmap, 0, 0, FRAME_SIZE, FRAME_SIZE, 0, 0, FRAME_SIZE, FRAME_SIZE)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob?.type === 'image/png' && blob.size > 0) resolve(blob)
        else reject(new Error('The action thumbnail could not be created.'))
      }, 'image/png')
    })
  } finally {
    bitmap.close()
  }
}

const hash = async (blob: Blob): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

const actionSheetPackage = async (
  ownerUid: string,
  image: Blob,
  identity: { packageId: string; name: string } = {
    packageId: 'original-actions',
    name: 'Original actions',
  },
): Promise<{
  manifest: AppearanceManifest
  payloads: readonly { id: string; blob: Blob }[]
}> => {
  const base = await staticAppearancePackage(ownerUid, image, identity)
  const imagePayload = base.payloads[0]?.blob
  if (!imagePayload || base.manifest.canvasSize.w !== 256 || base.manifest.canvasSize.h !== 320)
    throw new Error('The original action sheet must be 256 × 320 pixels.')
  const thumbnail = await thumbnailFrom(imagePayload)
  const thumbnailHash = await hash(thumbnail)
  const clips: AppearanceManifest['clips'] = {}
  for (const [row, action] of ACTION_ROWS.entries()) {
    const frameDuration = action === 'idle' ? 260 : 140
    const baseFrames = Array.from({ length: 4 }, (_, column) => ({
      payloadId: 'image',
      cropRect: { x: column * FRAME_SIZE, y: row * FRAME_SIZE, w: FRAME_SIZE, h: FRAME_SIZE },
      sourceSize: { w: FRAME_SIZE, h: FRAME_SIZE },
      sourceOffset: { x: 0, y: 0 },
      footAnchor: { x: FRAME_SIZE / 2, y: 58 },
      durationMs: frameDuration,
    }))
    const direct = { loop: true, base: baseFrames }
    clips[action] = { down: direct, up: direct, right: direct, left: { mirrorOf: 'right' } }
  }
  const manifest: AppearanceManifest = {
    ...base.manifest,
    style: 'pixel',
    canvasSize: { w: FRAME_SIZE, h: FRAME_SIZE },
    displayHeightTiles: 2,
    payloads: base.manifest.payloads.map((payload) =>
      payload.id === 'thumbnail'
        ? {
            ...payload,
            mime: 'image/png',
            byteLength: thumbnail.size,
            width: FRAME_SIZE,
            height: FRAME_SIZE,
            sha256: thumbnailHash,
          }
        : payload,
    ),
    eventAliases: {
      watering: 'farm',
      farming: 'farm',
      working: 'farm',
      celebrating: 'celebrate',
      waving: 'celebrate',
    },
    clips,
  }
  const problems = validateAppearanceManifest(manifest)
  if (problems.length) throw new Error(problems[0])
  return {
    manifest,
    payloads: [
      { id: 'image', blob: imagePayload },
      { id: 'thumbnail', blob: thumbnail },
    ],
  }
}

export { actionSheetPackage }
