import {
  APPEARANCE_ACTIONS,
  APPEARANCE_FACINGS,
  APPEARANCE_LIMITS,
  validateAppearanceManifest,
  type AppearanceManifest,
} from '@/shared/assets/appearance-package.dto.ts'
import {
  directClip,
  resolvedClip,
  validSourceCrops,
  type AssignedExtraFrame,
} from './creator-draft.helper.ts'
import type { LiveDraft, LiveSource } from './creator-draft.hook.ts'
import { detectImageMime } from './source-image.helper.ts'
import { zipEntries } from './creator-zip.helper.ts'
import { gridCell, type Rect } from './sprite-sheet.helper.ts'

interface PackageStats {
  baseBytes: number
  extraBytes: number
  thumbnailBytes: number
  sourceBytes: number
  decodedBaseBytes: number
  decodedTotalBytes: number
  manifestBytes: number
  zipBytes: number
}

interface CreatorPackage {
  blob: Blob
  thumbnail: Blob
  manifest: AppearanceManifest
  payloadBlobs: ReadonlyMap<string, Blob>
  stats: PackageStats
}

interface Cell {
  source: LiveSource
  rect: Rect
}

const compareCreatorVersion = (current: AppearanceManifest, previous: AppearanceManifest) => {
  const changedDirections = APPEARANCE_ACTIONS.flatMap((action) =>
    APPEARANCE_FACINGS.filter(
      (facing) =>
        JSON.stringify(current.clips[action]?.[facing]) !==
        JSON.stringify(previous.clips[action]?.[facing]),
    ).map((facing) => `${action} · ${facing}`),
  )
  const previousPayloads = new Map(previous.payloads.map((payload) => [payload.id, payload]))
  const changedPayloads = current.payloads.filter((payload) => {
    const old = previousPayloads.get(payload.id)
    return (
      !old ||
      payload.sha256 !== old.sha256 ||
      payload.assetKey !== old.assetKey ||
      payload.mime !== old.mime ||
      payload.layer !== old.layer ||
      payload.byteLength !== old.byteLength ||
      payload.width !== old.width ||
      payload.height !== old.height
    )
  }).length
  const contentChanged =
    changedDirections.length > 0 ||
    changedPayloads > 0 ||
    current.payloads.length !== previous.payloads.length ||
    current.style !== previous.style ||
    current.displayHeightTiles !== previous.displayHeightTiles ||
    current.canvasSize.w !== previous.canvasSize.w ||
    current.canvasSize.h !== previous.canvasSize.h ||
    JSON.stringify(current.eventAliases) !== JSON.stringify(previous.eventAliases)
  return {
    changedDirections,
    changedPayloads,
    sameVersionConflict: current.versionId === previous.versionId && contentChanged,
  }
}

const identifier = /^[A-Za-z0-9-]{1,64}$/
const png = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob?.type === 'image/png' && blob.size > 0) resolve(blob)
      else reject(new Error('Could not encode a lossless PNG. The draft was kept.'))
    }, 'image/png')
  })

const sha256 = async (blob: Blob): Promise<string> => {
  if (!globalThis.crypto?.subtle) throw new Error('Package export needs a secure browser context.')
  const bytes = await blob.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

const sourceExtension = async (source: File): Promise<string> => {
  const mime = detectImageMime(new Uint8Array(await source.slice(0, 12).arrayBuffer()))
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/jpeg') return 'jpg'
  throw new Error(`Unsupported source format: ${source.name}`)
}

const sourceCell = (
  sources: readonly LiveSource[],
  sourceId: string,
  cellIndex: number,
): Cell | null => {
  const source = sources.find((item) => item.id === sourceId)
  const rect = source && gridCell(source.image.width, source.image.height, source.grid, cellIndex)
  return source && rect ? { source, rect } : null
}

const exportProblems = (draft: LiveDraft): string[] => {
  const problems: string[] = []
  if (!draft.name.trim()) problems.push('Enter a name.')
  if (!identifier.test(draft.packageId))
    problems.push('Enter a package ID using 1–64 letters, numbers, or hyphens.')
  if (!identifier.test(draft.versionId))
    problems.push('Enter a version using 1–64 letters, numbers, or hyphens.')
  if (!draft.sources.length) problems.push('Import at least one source image.')
  if (
    !validSourceCrops(
      draft.sources.map((source) => ({
        id: source.id,
        width: source.image.width,
        height: source.image.height,
        grid: source.grid,
      })),
    )
  )
    problems.push('Fix a source grid that does not fit its image.')
  for (const action of ['idle', 'walk'] as const) {
    for (const facing of APPEARANCE_FACINGS) {
      if (!resolvedClip(draft.clips, action, facing)?.frames.length)
        problems.push(`Assign ${action} · ${facing}.`)
    }
  }
  let payloadCount = 1
  for (const action of APPEARANCE_ACTIONS) {
    for (const facing of APPEARANCE_FACINGS) {
      const clip = draft.clips[action]?.[facing]
      if (!clip) continue
      if ('mirrorOf' in clip) {
        const opposite = facing === 'left' ? 'right' : facing === 'right' ? 'left' : null
        if (
          clip.mirrorOf !== opposite ||
          !directClip(draft.clips, action, clip.mirrorOf)?.frames.length
        )
          problems.push(`${action} · ${facing} has an invalid mirror.`)
        continue
      }
      payloadCount += 1 + (clip.extra ? 1 : 0)
      for (const frame of [...clip.frames, ...(clip.extra ?? [])]) {
        if (!sourceCell(draft.sources, frame.sourceId, frame.cellIndex))
          problems.push(`${action} · ${facing} references a missing source cell.`)
      }
      if (clip.extra && (clip.frames.length !== 4 || clip.extra.length !== 4))
        problems.push(`${action} · ${facing} needs four base and four extra frames.`)
    }
  }
  if (payloadCount > APPEARANCE_LIMITS.payloads)
    problems.push(`Too many image payloads (${payloadCount}/${APPEARANCE_LIMITS.payloads}).`)
  return [...new Set(problems)]
}

const atlasColumns = (width: number, height: number, count: number): number => {
  for (const columns of count === 1 ? [1] : [2, 4, 1]) {
    if (columns > count) continue
    const rows = Math.ceil(count / columns)
    if (
      width * columns <= APPEARANCE_LIMITS.atlasSide &&
      height * rows <= APPEARANCE_LIMITS.atlasSide &&
      width * columns * height * rows * 4 <= APPEARANCE_LIMITS.atlasRgbaBytes
    )
      return columns
  }
  return 0
}

const buildCreatorPackage = async (draft: LiveDraft): Promise<CreatorPackage> => {
  const problems = exportProblems(draft)
  if (problems.length) throw new Error(problems[0])

  const cells: Cell[] = []
  for (const action of APPEARANCE_ACTIONS) {
    for (const facing of APPEARANCE_FACINGS) {
      const clip = directClip(draft.clips, action, facing)
      for (const frame of [...(clip?.frames ?? []), ...(clip?.extra ?? [])]) {
        const cell = sourceCell(draft.sources, frame.sourceId, frame.cellIndex)
        if (!cell) throw new Error(`${action} · ${facing} has an invalid source cell.`)
        cells.push(cell)
      }
    }
  }
  const canvasSize = {
    w: Math.max(...cells.map((cell) => cell.rect.w)),
    h: Math.max(...cells.map((cell) => cell.rect.h)),
  }
  if (canvasSize.w > APPEARANCE_LIMITS.atlasSide || canvasSize.h > APPEARANCE_LIMITS.atlasSide)
    throw new Error('A frame exceeds the 2048 px canvas limit.')

  const bitmaps = new Map<string, ImageBitmap>()
  const assetNamespace = (await sha256(new Blob([`${draft.packageId}/${draft.versionId}`]))).slice(
    0,
    32,
  )
  const payloads: AppearanceManifest['payloads'] = []
  const entries: { path: string; blob: Blob }[] = []
  const clips: AppearanceManifest['clips'] = {}
  let thumbnailBlob: Blob | undefined
  const stats: PackageStats = {
    baseBytes: 0,
    extraBytes: 0,
    thumbnailBytes: 0,
    sourceBytes: 0,
    decodedBaseBytes: 0,
    decodedTotalBytes: 0,
    manifestBytes: 0,
    zipBytes: 0,
  }

  const addPayload = async (
    id: string,
    layer: 'base' | 'extra' | 'thumbnail',
    canvas: HTMLCanvasElement,
  ) => {
    const blob = await png(canvas)
    if (blob.size > APPEARANCE_LIMITS.payloadBytes)
      throw new Error(
        `${id} is ${Math.ceil(blob.size / 1024)} KiB; the payload limit is 256 KiB. The image was not resized.`,
      )
    payloads.push({
      id,
      layer,
      assetKey: `ap-${assetNamespace}-${id}`,
      mime: 'image/png',
      byteLength: blob.size,
      width: canvas.width,
      height: canvas.height,
      sha256: await sha256(blob),
    })
    entries.push({ path: `assets/${id}.png`, blob })
    if (layer === 'base') {
      stats.baseBytes += blob.size
      stats.decodedBaseBytes += canvas.width * canvas.height * 4
    } else if (layer === 'extra') stats.extraBytes += blob.size
    else stats.thumbnailBytes += blob.size
    stats.decodedTotalBytes += canvas.width * canvas.height * 4
  }

  const addAtlas = async (
    action: string,
    facing: string,
    layer: 'base' | 'extra',
    frames: readonly { sourceId: string; cellIndex: number }[],
  ) => {
    const columns = atlasColumns(canvasSize.w, canvasSize.h, frames.length)
    if (!columns)
      throw new Error(
        `${action} · ${facing} ${layer} frames exceed the 2048 px or 8 MiB atlas limit.`,
      )
    const canvas = document.createElement('canvas')
    canvas.width = canvasSize.w * columns
    canvas.height = canvasSize.h * Math.ceil(frames.length / columns)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is unavailable for package export.')
    context.imageSmoothingEnabled = false
    const id = `${action}-${facing}-${layer}`
    const refs: {
      payloadId: string
      cropRect: Rect
      sourceSize: typeof canvasSize
      sourceOffset: { x: number; y: number }
      footAnchor: { x: number; y: number }
    }[] = []
    frames.forEach((frame, index) => {
      const cell = sourceCell(draft.sources, frame.sourceId, frame.cellIndex)
      if (!cell) throw new Error(`${action} · ${facing} has an invalid source cell.`)
      const bitmap = bitmaps.get(cell.source.id)
      if (!bitmap) throw new Error('A source image could not be decoded.')
      const sourceOffset = {
        x: Math.floor((canvasSize.w - cell.rect.w) / 2),
        y: canvasSize.h - cell.rect.h,
      }
      const x = (index % columns) * canvasSize.w + sourceOffset.x
      const y = Math.floor(index / columns) * canvasSize.h + sourceOffset.y
      context.drawImage(
        bitmap,
        cell.rect.x,
        cell.rect.y,
        cell.rect.w,
        cell.rect.h,
        x,
        y,
        cell.rect.w,
        cell.rect.h,
      )
      refs.push({
        payloadId: id,
        cropRect: { x, y, w: cell.rect.w, h: cell.rect.h },
        sourceSize: canvasSize,
        sourceOffset,
        footAnchor: { x: canvasSize.w / 2, y: canvasSize.h },
      })
    })
    await addPayload(id, layer, canvas)
    return refs
  }

  try {
    for (const source of draft.sources) bitmaps.set(source.id, await createImageBitmap(source.file))
    for (const action of APPEARANCE_ACTIONS) {
      const directions = draft.clips[action]
      if (!directions) continue
      const output: AppearanceManifest['clips'][string] = {}
      for (const facing of APPEARANCE_FACINGS) {
        const clip = directions[facing]
        if (!clip) continue
        if ('mirrorOf' in clip) {
          output[facing] = { mirrorOf: clip.mirrorOf }
          continue
        }
        const base = await addAtlas(action, facing, 'base', clip.frames)
        const extra = clip.extra ? await addAtlas(action, facing, 'extra', clip.extra) : null
        output[facing] = {
          loop: true,
          base: base.map((ref, index) => ({ ...ref, durationMs: clip.frames[index].durationMs })),
          ...(extra
            ? {
                extra: extra.map((ref, index) => ({
                  ...ref,
                  splitAtMs: (clip.extra as AssignedExtraFrame[])[index].splitAtMs,
                })),
              }
            : {}),
        }
      }
      clips[action] = output
    }

    const front = directClip(draft.clips, 'idle', 'down')?.frames[0]
    const frontCell = front && sourceCell(draft.sources, front.sourceId, front.cellIndex)
    const frontBitmap = frontCell && bitmaps.get(frontCell.source.id)
    if (!frontCell || !frontBitmap) throw new Error('Assign a front idle frame for the thumbnail.')
    const thumbnail = document.createElement('canvas')
    thumbnail.width = 128
    thumbnail.height = 128
    const context = thumbnail.getContext('2d')
    if (!context) throw new Error('Canvas is unavailable for thumbnail export.')
    context.imageSmoothingEnabled = draft.style === 'smooth'
    const scale = Math.min(112 / frontCell.rect.w, 112 / frontCell.rect.h)
    const w = Math.max(1, Math.round(frontCell.rect.w * scale))
    const h = Math.max(1, Math.round(frontCell.rect.h * scale))
    context.drawImage(
      frontBitmap,
      frontCell.rect.x,
      frontCell.rect.y,
      frontCell.rect.w,
      frontCell.rect.h,
      Math.floor((128 - w) / 2),
      128 - h - 8,
      w,
      h,
    )
    await addPayload('thumbnail', 'thumbnail', thumbnail)
    thumbnailBlob = entries.at(-1)?.blob
  } finally {
    for (const bitmap of bitmaps.values()) bitmap.close()
  }

  const manifest: AppearanceManifest = {
    schemaVersion: 1,
    source: 'official',
    packageId: draft.packageId,
    versionId: draft.versionId,
    name: draft.name,
    style: draft.style,
    renderer: 'sprite',
    canvasSize,
    displayHeightTiles: draft.displayHeightTiles,
    thumbnailId: 'thumbnail',
    payloads,
    clips,
  }
  const errors = validateAppearanceManifest(manifest)
  if (errors.length) throw new Error(errors[0])
  if (!thumbnailBlob) throw new Error('Thumbnail export failed.')
  const manifestBlob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' })
  stats.manifestBytes = manifestBlob.size
  if (stats.manifestBytes > APPEARANCE_LIMITS.manifestBytes)
    throw new Error('The manifest exceeds 64 KiB.')
  entries.unshift({ path: 'appearance-manifest.json', blob: manifestBlob })
  entries.push({
    path: 'assets.json',
    blob: new Blob(
      [
        JSON.stringify(
          {
            assets: Object.fromEntries(
              payloads.map((payload) => [
                payload.assetKey,
                { kind: 'image', url: `./assets/${payload.id}.png`, filter: draft.style },
              ]),
            ),
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    ),
  })

  const sources = []
  for (const [index, source] of draft.sources.entries()) {
    const number = String(index + 1).padStart(2, '0')
    const current = `sources/${number}-current.${await sourceExtension(source.file)}`
    entries.push({ path: current, blob: source.file })
    stats.sourceBytes += source.file.size
    let original: string | undefined
    if (source.originalFile) {
      original = `sources/${number}-original.${await sourceExtension(source.originalFile)}`
      entries.push({ path: original, blob: source.originalFile })
      stats.sourceBytes += source.originalFile.size
    }
    sources.push({
      name: source.file.name,
      current,
      ...(original ? { originalName: source.originalFile?.name, original } : {}),
      backgroundRemoved: source.backgroundRemoved,
      grid: source.grid,
    })
  }
  entries.push({
    path: 'creator-sources.json',
    blob: new Blob([JSON.stringify({ name: draft.name, sources }, null, 2)], {
      type: 'application/json',
    }),
  })
  const blob = await zipEntries(entries)
  stats.zipBytes = blob.size
  return {
    blob,
    thumbnail: thumbnailBlob,
    manifest,
    payloadBlobs: new Map(
      payloads.flatMap((payload) => {
        const entry = entries.find((item) => item.path === `assets/${payload.id}.png`)
        return entry ? [[payload.id, entry.blob] as const] : []
      }),
    ),
    stats,
  }
}

export { buildCreatorPackage, compareCreatorVersion, exportProblems, type CreatorPackage }
