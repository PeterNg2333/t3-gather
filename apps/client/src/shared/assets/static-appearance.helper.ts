import {
  APPEARANCE_LIMITS,
  validateAppearanceManifest,
  type AppearanceManifest,
} from './appearance-package.dto.ts'

const PNG_HEADER = [137, 80, 78, 71, 13, 10, 26, 10]

const imageMime = (header: Uint8Array): 'image/png' | 'image/webp' | 'image/jpeg' | null => {
  if (PNG_HEADER.every((byte, index) => header[index] === byte)) return 'image/png'
  if (header[0] === 255 && header[1] === 216 && header[2] === 255) return 'image/jpeg'
  if (
    String.fromCharCode(...header.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...header.slice(8, 12)) === 'WEBP'
  )
    return 'image/webp'
  return null
}

const pngFromBitmap = (bitmap: ImageBitmap): Promise<Blob> => {
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Image conversion is unavailable.')
  context.drawImage(bitmap, 0, 0)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob?.type === 'image/png' && blob.size > 0) resolve(blob)
      else reject(new Error('The JPEG image could not be converted to PNG.'))
    }, 'image/png')
  })
}

const hashBlob = async (blob: Blob): Promise<string> => {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

const staticAppearancePackage = async (
  ownerUid: string,
  image: Blob,
  identity: { packageId: string; name: string } = {
    packageId: 'original-avatar',
    name: 'Original avatar',
  },
): Promise<{
  manifest: AppearanceManifest
  payloads: readonly { id: string; blob: Blob }[]
}> => {
  if (!image.size || image.size > 8 * 1024 * 1024)
    throw new Error('The single image exceeds the 8 MiB source limit.')
  const mime = imageMime(new Uint8Array(await image.slice(0, 12).arrayBuffer()))
  if (!mime) throw new Error('Use a PNG, WebP, or JPEG image for this appearance.')
  if (mime !== 'image/jpeg' && image.size > APPEARANCE_LIMITS.payloadBytes)
    throw new Error('The single image exceeds the 256 KiB appearance limit.')
  const source = new Blob([await image.arrayBuffer()], { type: mime })
  const bitmap = await createImageBitmap(source)
  const { width, height } = bitmap
  let blob: Blob
  try {
    if (
      width < 1 ||
      height < 1 ||
      width > APPEARANCE_LIMITS.atlasSide ||
      height > APPEARANCE_LIMITS.atlasSide ||
      width * height * 4 > APPEARANCE_LIMITS.atlasRgbaBytes
    )
      throw new Error('The single image exceeds the appearance canvas limit.')
    blob = mime === 'image/jpeg' ? await pngFromBitmap(bitmap) : source
  } finally {
    bitmap.close()
  }
  if (blob.size > APPEARANCE_LIMITS.payloadBytes)
    throw new Error('The single image exceeds the 256 KiB appearance limit.')
  const storedMime = mime === 'image/jpeg' ? 'image/png' : mime
  const sha256 = await hashBlob(blob)
  const sourceHeight = Math.max(width, height)
  const frame = {
    payloadId: 'image',
    cropRect: { x: 0, y: 0, w: width, h: height },
    sourceSize: { w: width, h: sourceHeight },
    sourceOffset: { x: 0, y: sourceHeight - height },
    footAnchor: { x: width / 2, y: sourceHeight },
    durationMs: 1_000,
  }
  const clip = { loop: false, base: [frame] }
  const directions = { up: clip, down: clip, left: { mirrorOf: 'right' as const }, right: clip }
  const manifest: AppearanceManifest = {
    schemaVersion: 1,
    source: 'personal',
    packageId: identity.packageId,
    versionId: `v-${sha256.slice(0, 24)}`,
    ownerUid,
    name: identity.name,
    style: 'smooth',
    renderer: 'sprite',
    canvasSize: { w: width, h: sourceHeight },
    displayHeightTiles: Math.min(height / width, 1.5) * (sourceHeight / height),
    thumbnailId: 'thumbnail',
    payloads: [
      {
        id: 'image',
        layer: 'base',
        mime: storedMime,
        byteLength: blob.size,
        width,
        height,
        sha256,
      },
      {
        id: 'thumbnail',
        layer: 'thumbnail',
        mime: storedMime,
        byteLength: blob.size,
        width,
        height,
        sha256,
      },
    ],
    clips: { idle: directions, walk: directions },
  }
  const problems = validateAppearanceManifest(manifest)
  if (problems.length) throw new Error(problems[0])
  return {
    manifest,
    payloads: [
      { id: 'image', blob },
      { id: 'thumbnail', blob },
    ],
  }
}

export { staticAppearancePackage }
