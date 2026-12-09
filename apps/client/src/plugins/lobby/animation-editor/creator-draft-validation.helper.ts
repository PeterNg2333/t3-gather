import {
  CREATOR_ACTIONS,
  CREATOR_FACINGS,
  MAX_DRAFT_BYTES,
  MAX_DRAFT_SOURCES,
  type CreatorAction,
  type CreatorDraftData,
  type CreatorFacing,
  type DraftSourceRecord,
} from './creator-draft.contract.ts'
import type { GridSettings } from './sprite-sheet.helper.ts'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const validId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(value)

const validText = (value: unknown, maxLength: number): value is string =>
  typeof value === 'string' && value.length <= maxLength

const validBlob = (value: unknown): value is Blob =>
  value instanceof Blob && value.size >= 1 && value.size <= 8 * 1024 * 1024

const isGrid = (value: unknown): value is GridSettings => {
  if (!isRecord(value)) return false
  const { columns, rows, marginX, marginY, gapX, gapY } = value
  if (typeof columns !== 'number' || typeof rows !== 'number') return false
  if (!Number.isInteger(columns) || !Number.isInteger(rows)) return false
  if (columns < 1 || columns > 16 || rows < 1 || rows > 16) return false
  return [marginX, marginY, gapX, gapY].every(
    (number) => typeof number === 'number' && Number.isInteger(number) && number >= 0,
  )
}

const validDisplayHeight = (value: unknown): boolean =>
  value === undefined ||
  (typeof value === 'number' && Number.isFinite(value) && value >= 0.5 && value <= 2)

const validHeader = (value: Record<string, unknown>): boolean => {
  if (value.schemaVersion !== 1 || !validText(value.name, 80)) return false
  if (value.packageId !== undefined && value.packageId !== '' && !validId(value.packageId))
    return false
  if (value.promptNotes !== undefined && !validText(value.promptNotes, 1000)) return false
  if (!validId(value.versionId)) return false
  if (value.style !== 'pixel' && value.style !== 'smooth') return false
  return validDisplayHeight(value.displayHeightTiles)
}

const validSource = (value: unknown): value is DraftSourceRecord => {
  if (!isRecord(value)) return false
  if (!validId(value.id) || !validText(value.name, 120)) return false
  if (!validBlob(value.blob)) return false
  if (value.originalBlob !== undefined && !validBlob(value.originalBlob)) return false
  if (value.originalName !== undefined && !validText(value.originalName, 120)) return false
  if (value.backgroundRemoved !== undefined && typeof value.backgroundRemoved !== 'boolean')
    return false
  if (value.backgroundRemoved === true && !(value.originalBlob instanceof Blob)) return false
  return isGrid(value.grid)
}

const sourceMapFor = (sources: unknown[]): Map<string, DraftSourceRecord> | null => {
  if (sources.length < 1 || sources.length > MAX_DRAFT_SOURCES) return null
  const sourceMap = new Map<string, DraftSourceRecord>()
  let totalBytes = 0
  for (const source of sources) {
    if (!validSource(source) || sourceMap.has(source.id)) return null
    sourceMap.set(source.id, source)
    totalBytes += source.blob.size + (source.originalBlob?.size ?? 0)
  }
  return totalBytes <= MAX_DRAFT_BYTES ? sourceMap : null
}

const validCell = (
  frame: Record<string, unknown>,
  sources: ReadonlyMap<string, DraftSourceRecord>,
): boolean => {
  if (typeof frame.sourceId !== 'string') return false
  const source = sources.get(frame.sourceId)
  if (!source || !Number.isInteger(frame.cellIndex)) return false
  const index = Number(frame.cellIndex)
  return index >= 0 && index < source.grid.columns * source.grid.rows
}

const validFrame = (
  value: unknown,
  sources: ReadonlyMap<string, DraftSourceRecord>,
): value is { durationMs: number } => {
  if (!isRecord(value) || !validCell(value, sources)) return false
  if (!Number.isInteger(value.durationMs)) return false
  const duration = Number(value.durationMs)
  return duration >= 50 && duration <= 1000
}

const validExtraFrame = (
  value: unknown,
  durationMs: number,
  sources: ReadonlyMap<string, DraftSourceRecord>,
): boolean => {
  if (!isRecord(value) || !validCell(value, sources)) return false
  if (!Number.isInteger(value.splitAtMs)) return false
  const splitAtMs = Number(value.splitAtMs)
  return splitAtMs >= 1 && splitAtMs < durationMs
}

const validMirror = (
  facing: string,
  clip: Record<string, unknown>,
  directions: Record<string, unknown>,
): boolean => {
  const opposite =
    (facing === 'left' && clip.mirrorOf === 'right') ||
    (facing === 'right' && clip.mirrorOf === 'left')
  if (!opposite) return false
  const target = directions[String(clip.mirrorOf)]
  return isRecord(target) && Array.isArray(target.frames) && target.frames.length > 0
}

const validDirectClip = (
  clip: Record<string, unknown>,
  sources: ReadonlyMap<string, DraftSourceRecord>,
): boolean => {
  const { frames, extra } = clip
  if (!Array.isArray(frames) || frames.length < 1 || frames.length > 4) return false
  if (!frames.every((frame) => validFrame(frame, sources))) return false
  if (extra === undefined) return true
  if (frames.length !== 4 || !Array.isArray(extra) || extra.length !== 4) return false
  return extra.every((frame, index) =>
    validExtraFrame(frame, (frames[index] as { durationMs: number }).durationMs, sources),
  )
}

const validClips = (
  clips: Record<string, unknown>,
  sources: ReadonlyMap<string, DraftSourceRecord>,
): boolean => {
  for (const [action, directions] of Object.entries(clips)) {
    if (!CREATOR_ACTIONS.includes(action as CreatorAction) || !isRecord(directions)) return false
    for (const [facing, clip] of Object.entries(directions)) {
      if (!CREATOR_FACINGS.includes(facing as CreatorFacing) || !isRecord(clip)) return false
      const valid =
        'mirrorOf' in clip ? validMirror(facing, clip, directions) : validDirectClip(clip, sources)
      if (!valid) return false
    }
  }
  return true
}

const isCreatorDraftData = (value: unknown): value is CreatorDraftData => {
  if (!isRecord(value) || !validHeader(value)) return false
  if (!Array.isArray(value.sources) || !isRecord(value.clips)) return false
  const sources = sourceMapFor(value.sources)
  return sources !== null && validClips(value.clips, sources)
}

export { isCreatorDraftData }
