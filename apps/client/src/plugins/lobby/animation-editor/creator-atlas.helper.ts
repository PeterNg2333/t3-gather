import {
  APPEARANCE_ACTIONS,
  APPEARANCE_FACINGS,
  APPEARANCE_LIMITS,
  type AppearanceManifest,
} from '@/shared/assets/appearance-package.dto.ts'
import { directClip, type AssignedExtraFrame } from './creator-draft.helper.ts'
import type { LiveDraft, LiveSource } from './creator-draft.hook.ts'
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

interface PackageEntry {
  path: string
  blob: Blob
}

interface Cell {
  source: LiveSource
  rect: Rect
}

interface AtlasFrame {
  payloadId: string
  cropRect: Rect
  sourceSize: { w: number; h: number }
  sourceOffset: { x: number; y: number }
  footAnchor: { x: number; y: number }
}

const png = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob?.type === 'image/png' && blob.size > 0) resolve(blob)
      else reject(new Error('Could not encode a lossless PNG. The draft was kept.'))
    }, 'image/png')
  })

const sha256Blob = async (blob: Blob): Promise<string> => {
  if (!globalThis.crypto?.subtle) throw new Error('Package export needs a secure browser context.')
  const bytes = await blob.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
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

const canvasSizeFor = (draft: LiveDraft): { w: number; h: number } => {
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
  const size = {
    w: Math.max(...cells.map((cell) => cell.rect.w)),
    h: Math.max(...cells.map((cell) => cell.rect.h)),
  }
  if (size.w > APPEARANCE_LIMITS.atlasSide || size.h > APPEARANCE_LIMITS.atlasSide)
    throw new Error('A frame exceeds the 2048 px canvas limit.')
  return size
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

class CreatorAtlas {
  readonly payloads: AppearanceManifest['payloads'] = []
  readonly entries: PackageEntry[] = []
  readonly clips: AppearanceManifest['clips'] = {}
  readonly stats: PackageStats = {
    baseBytes: 0,
    extraBytes: 0,
    thumbnailBytes: 0,
    sourceBytes: 0,
    decodedBaseBytes: 0,
    decodedTotalBytes: 0,
    manifestBytes: 0,
    zipBytes: 0,
  }
  private readonly bitmaps = new Map<string, ImageBitmap>()

  constructor(
    private readonly draft: LiveDraft,
    private readonly canvasSize: { w: number; h: number },
    private readonly assetNamespace: string,
  ) {}

  async render(): Promise<Blob> {
    try {
      for (const source of this.draft.sources)
        this.bitmaps.set(source.id, await createImageBitmap(source.file))
      await this.addClips()
      return await this.addThumbnail()
    } finally {
      for (const bitmap of this.bitmaps.values()) bitmap.close()
    }
  }

  private async addPayload(
    id: string,
    layer: 'base' | 'extra' | 'thumbnail',
    canvas: HTMLCanvasElement,
  ): Promise<Blob> {
    const blob = await png(canvas)
    if (blob.size > APPEARANCE_LIMITS.payloadBytes)
      throw new Error(
        `${id} is ${Math.ceil(blob.size / 1024)} KiB; the payload limit is 256 KiB. The image was not resized.`,
      )
    this.payloads.push({
      id,
      layer,
      assetKey: `ap-${this.assetNamespace}-${id}`,
      mime: 'image/png',
      byteLength: blob.size,
      width: canvas.width,
      height: canvas.height,
      sha256: await sha256Blob(blob),
    })
    this.entries.push({ path: `assets/${id}.png`, blob })
    if (layer === 'base') {
      this.stats.baseBytes += blob.size
      this.stats.decodedBaseBytes += canvas.width * canvas.height * 4
    } else if (layer === 'extra') this.stats.extraBytes += blob.size
    else this.stats.thumbnailBytes += blob.size
    this.stats.decodedTotalBytes += canvas.width * canvas.height * 4
    return blob
  }

  private async addAtlas(
    action: string,
    facing: string,
    layer: 'base' | 'extra',
    frames: readonly { sourceId: string; cellIndex: number }[],
  ): Promise<AtlasFrame[]> {
    const columns = atlasColumns(this.canvasSize.w, this.canvasSize.h, frames.length)
    if (!columns)
      throw new Error(
        `${action} · ${facing} ${layer} frames exceed the 2048 px or 8 MiB atlas limit.`,
      )
    const canvas = document.createElement('canvas')
    canvas.width = this.canvasSize.w * columns
    canvas.height = this.canvasSize.h * Math.ceil(frames.length / columns)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is unavailable for package export.')
    context.imageSmoothingEnabled = false
    const id = `${action}-${facing}-${layer}`
    const refs: AtlasFrame[] = []
    frames.forEach((frame, index) => {
      const cell = sourceCell(this.draft.sources, frame.sourceId, frame.cellIndex)
      if (!cell) throw new Error(`${action} · ${facing} has an invalid source cell.`)
      const bitmap = this.bitmaps.get(cell.source.id)
      if (!bitmap) throw new Error('A source image could not be decoded.')
      const sourceOffset = {
        x: Math.floor((this.canvasSize.w - cell.rect.w) / 2),
        y: this.canvasSize.h - cell.rect.h,
      }
      const x = (index % columns) * this.canvasSize.w + sourceOffset.x
      const y = Math.floor(index / columns) * this.canvasSize.h + sourceOffset.y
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
        sourceSize: this.canvasSize,
        sourceOffset,
        footAnchor: { x: this.canvasSize.w / 2, y: this.canvasSize.h },
      })
    })
    await this.addPayload(id, layer, canvas)
    return refs
  }

  private async addClips(): Promise<void> {
    for (const action of APPEARANCE_ACTIONS) {
      const directions = this.draft.clips[action]
      if (!directions) continue
      const output: AppearanceManifest['clips'][string] = {}
      for (const facing of APPEARANCE_FACINGS) {
        const clip = directions[facing]
        if (!clip) continue
        if ('mirrorOf' in clip) {
          output[facing] = { mirrorOf: clip.mirrorOf }
          continue
        }
        const base = await this.addAtlas(action, facing, 'base', clip.frames)
        const extra = clip.extra ? await this.addAtlas(action, facing, 'extra', clip.extra) : null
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
      this.clips[action] = output
    }
  }

  private async addThumbnail(): Promise<Blob> {
    const front =
      directClip(this.draft.clips, 'idle', 'down')?.frames[0] ??
      APPEARANCE_FACINGS.map(
        (facing) => directClip(this.draft.clips, 'idle', facing)?.frames[0],
      ).find(Boolean)
    const frontCell = front && sourceCell(this.draft.sources, front.sourceId, front.cellIndex)
    const frontBitmap = frontCell && this.bitmaps.get(frontCell.source.id)
    if (!frontCell || !frontBitmap)
      throw new Error('Add at least one Stand frame for the thumbnail.')
    const thumbnail = document.createElement('canvas')
    thumbnail.width = 128
    thumbnail.height = 128
    const context = thumbnail.getContext('2d')
    if (!context) throw new Error('Canvas is unavailable for thumbnail export.')
    context.imageSmoothingEnabled = this.draft.style === 'smooth'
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
    return this.addPayload('thumbnail', 'thumbnail', thumbnail)
  }
}

export { CreatorAtlas, canvasSizeFor, sha256Blob, sourceCell }
export type { PackageEntry, PackageStats }
