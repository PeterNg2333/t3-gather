import { gridCell, type GridSettings, type TimelineFrame } from './sprite-sheet.helper.ts'

const CREATOR_ACTIONS = ['idle', 'walk', 'run', 'sit', 'typing'] as const
const CREATOR_FACINGS = ['down', 'up', 'right', 'left'] as const
const MAX_DRAFT_SOURCES = 8
const MAX_DRAFT_BYTES = 32 * 1024 * 1024
const MAX_DRAFT_RGBA_BYTES = 64 * 1024 * 1024

type CreatorAction = (typeof CREATOR_ACTIONS)[number]
type CreatorFacing = (typeof CREATOR_FACINGS)[number]
type CreatorStyle = 'pixel' | 'smooth'

interface AssignedFrame extends TimelineFrame {
  sourceId: string
}

interface AssignedExtraFrame {
  sourceId: string
  cellIndex: number
  splitAtMs: number
}

interface DirectClip {
  frames: AssignedFrame[]
  extra?: AssignedExtraFrame[]
}

interface MirrorClip {
  mirrorOf: 'left' | 'right'
}

type CreatorClip = DirectClip | MirrorClip
type CreatorClips = Partial<Record<CreatorAction, Partial<Record<CreatorFacing, CreatorClip>>>>

interface DraftSourceRecord {
  id: string
  name: string
  blob: Blob
  grid: GridSettings
  originalBlob?: Blob
  originalName?: string
  backgroundRemoved?: boolean
}

interface CreatorDraftData {
  schemaVersion: 1
  name: string
  packageId?: string
  promptNotes?: string
  versionId: string
  style: CreatorStyle
  displayHeightTiles?: number
  sources: DraftSourceRecord[]
  clips: CreatorClips
}

const emptyDraft = (): CreatorDraftData => ({
  schemaVersion: 1,
  name: '',
  packageId: '',
  promptNotes: '',
  versionId: 'v1',
  style: 'pixel',
  displayHeightTiles: 1.5,
  sources: [],
  clips: {},
})

const directFrames = (clips: CreatorClips, action: CreatorAction, facing: CreatorFacing) => {
  const clip = clips[action]?.[facing]
  return clip && 'frames' in clip ? clip.frames : []
}

const directClip = (
  clips: CreatorClips,
  action: CreatorAction,
  facing: CreatorFacing,
): DirectClip | null => {
  const clip = clips[action]?.[facing]
  return clip && 'frames' in clip ? clip : null
}

const resolvedClip = (
  clips: CreatorClips,
  action: CreatorAction,
  facing: CreatorFacing,
): { frames: AssignedFrame[]; extra?: AssignedExtraFrame[]; mirrored: boolean } | null => {
  const clip = clips[action]?.[facing]
  if (!clip) return null
  if ('frames' in clip) return { ...clip, mirrored: false }
  const target = clips[action]?.[clip.mirrorOf]
  return target && 'frames' in target ? { ...target, mirrored: true } : null
}

interface PlayedFrame extends AssignedFrame {
  layer: 'base' | 'extra'
  baseIndex: number
}

const playbackFrames = (
  clip: { frames: readonly AssignedFrame[]; extra?: readonly AssignedExtraFrame[] } | null,
  useExtra: boolean,
): PlayedFrame[] => {
  if (!clip) return []
  const enhanced = useExtra && clip.frames.length === 4 && clip.extra?.length === 4
  return clip.frames.flatMap((frame, baseIndex) => {
    const extra = enhanced ? clip.extra?.[baseIndex] : undefined
    if (!extra) return [{ ...frame, layer: 'base' as const, baseIndex }]
    return [
      { ...frame, durationMs: extra.splitAtMs, layer: 'base' as const, baseIndex },
      {
        sourceId: extra.sourceId,
        cellIndex: extra.cellIndex,
        durationMs: frame.durationMs - extra.splitAtMs,
        layer: 'extra' as const,
        baseIndex,
      },
    ]
  })
}

const importEightCells = (
  sourceId: string,
  start: number,
  order: 'interleaved' | 'base-first',
): DirectClip => {
  const baseCells = order === 'interleaved' ? [0, 2, 4, 6] : [0, 1, 2, 3]
  const extraCells = order === 'interleaved' ? [1, 3, 5, 7] : [4, 5, 6, 7]
  return {
    frames: baseCells.map((offset) => ({ sourceId, cellIndex: start + offset, durationMs: 125 })),
    extra: extraCells.map((offset) => ({ sourceId, cellIndex: start + offset, splitAtMs: 62 })),
  }
}

const sceneClip = (clips: CreatorClips, action: CreatorAction, facing: CreatorFacing) => {
  const requested = resolvedClip(clips, action, facing)
  if (requested?.frames.length) return { ...requested, action, fallback: false }
  const idle = resolvedClip(clips, 'idle', facing)
  return idle?.frames.length ? { ...idle, action: 'idle' as const, fallback: true } : null
}

const setClip = (
  clips: CreatorClips,
  action: CreatorAction,
  facing: CreatorFacing,
  clip: CreatorClip | null,
): CreatorClips => {
  const directions = { ...clips[action] }
  if (clip) directions[facing] = clip
  else {
    delete directions[facing]
    if (facing === 'left' || facing === 'right') {
      const opposite = facing === 'left' ? 'right' : 'left'
      const dependent = directions[opposite]
      if (dependent && 'mirrorOf' in dependent && dependent.mirrorOf === facing)
        delete directions[opposite]
    }
  }
  return { ...clips, [action]: directions }
}

const assignFrame = (
  clips: CreatorClips,
  action: CreatorAction,
  facing: CreatorFacing,
  frame: AssignedFrame,
  replaceIndex: number,
): CreatorClips => {
  const current = directFrames(clips, action, facing)
  const previous = directClip(clips, action, facing)
  const frames = [...current]
  if (replaceIndex >= 0 && replaceIndex < frames.length) frames[replaceIndex] = frame
  else if (frames.length < 4) frames.push(frame)
  return setClip(clips, action, facing, {
    frames,
    ...(frames.length === 4 && previous?.extra ? { extra: previous.extra } : {}),
  })
}

const affectedClips = (clips: CreatorClips, sourceId: string): string[] => {
  const affected: string[] = []
  for (const action of CREATOR_ACTIONS) {
    for (const facing of CREATOR_FACINGS) {
      const clip = clips[action]?.[facing]
      if (
        clip &&
        'frames' in clip &&
        [...clip.frames, ...(clip.extra ?? [])].some((frame) => frame.sourceId === sourceId)
      )
        affected.push(`${action} · ${facing}`)
      if (clip && 'mirrorOf' in clip) {
        const target = directClip(clips, action, clip.mirrorOf)
        if (
          target &&
          [...target.frames, ...(target.extra ?? [])].some((frame) => frame.sourceId === sourceId)
        )
          affected.push(`${action} · ${facing} (mirror)`)
      }
    }
  }
  return affected
}

const removeSourceFrames = (clips: CreatorClips, sourceId: string): CreatorClips => {
  let next = clips
  for (const action of CREATOR_ACTIONS) {
    for (const facing of CREATOR_FACINGS) {
      const clip = next[action]?.[facing]
      if (!clip || !('frames' in clip)) continue
      const frames = clip.frames.filter((frame) => frame.sourceId !== sourceId)
      const touchesExtra = clip.extra?.some((frame) => frame.sourceId === sourceId)
      if (frames.length === clip.frames.length && !touchesExtra) continue
      next = setClip(
        next,
        action,
        facing,
        frames.length
          ? {
              frames,
              ...(frames.length === 4 && !touchesExtra && clip.extra ? { extra: clip.extra } : {}),
            }
          : null,
      )
    }
    for (const facing of ['left', 'right'] as const) {
      const clip = next[action]?.[facing]
      if (clip && 'mirrorOf' in clip && !directFrames(next, action, clip.mirrorOf).length)
        next = setClip(next, action, facing, null)
    }
  }
  return next
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isGrid = (value: unknown): value is GridSettings => {
  if (!isRecord(value)) return false
  const { columns, rows, marginX, marginY, gapX, gapY } = value
  return (
    typeof columns === 'number' &&
    typeof rows === 'number' &&
    Number.isInteger(columns) &&
    Number.isInteger(rows) &&
    Number(columns) >= 1 &&
    Number(columns) <= 16 &&
    Number(rows) >= 1 &&
    Number(rows) <= 16 &&
    [marginX, marginY, gapX, gapY].every(
      (number) => typeof number === 'number' && Number.isInteger(number) && number >= 0,
    )
  )
}

const isCreatorDraftData = (value: unknown): value is CreatorDraftData => {
  if (!isRecord(value) || value.schemaVersion !== 1) return false
  if (
    typeof value.name !== 'string' ||
    value.name.length > 80 ||
    (value.packageId !== undefined &&
      (typeof value.packageId !== 'string' ||
        (value.packageId !== '' && !/^[A-Za-z0-9-]{1,64}$/.test(value.packageId)))) ||
    (value.promptNotes !== undefined &&
      (typeof value.promptNotes !== 'string' || value.promptNotes.length > 1000)) ||
    typeof value.versionId !== 'string' ||
    !/^[A-Za-z0-9-]{1,64}$/.test(value.versionId) ||
    (value.style !== 'pixel' && value.style !== 'smooth') ||
    (value.displayHeightTiles !== undefined &&
      (typeof value.displayHeightTiles !== 'number' ||
        !Number.isFinite(value.displayHeightTiles) ||
        value.displayHeightTiles < 0.5 ||
        value.displayHeightTiles > 2)) ||
    !Array.isArray(value.sources) ||
    value.sources.length < 1 ||
    value.sources.length > MAX_DRAFT_SOURCES ||
    !isRecord(value.clips)
  )
    return false

  const sourceMap = new Map<string, DraftSourceRecord>()
  let totalBytes = 0
  for (const source of value.sources) {
    if (
      !isRecord(source) ||
      typeof source.id !== 'string' ||
      !/^[A-Za-z0-9-]{1,64}$/.test(source.id) ||
      sourceMap.has(source.id) ||
      typeof source.name !== 'string' ||
      source.name.length > 120 ||
      !(source.blob instanceof Blob) ||
      source.blob.size < 1 ||
      source.blob.size > 8 * 1024 * 1024 ||
      (source.originalBlob !== undefined &&
        (!(source.originalBlob instanceof Blob) ||
          source.originalBlob.size < 1 ||
          source.originalBlob.size > 8 * 1024 * 1024)) ||
      (source.originalName !== undefined &&
        (typeof source.originalName !== 'string' || source.originalName.length > 120)) ||
      (source.backgroundRemoved !== undefined && typeof source.backgroundRemoved !== 'boolean') ||
      (source.backgroundRemoved === true && !(source.originalBlob instanceof Blob)) ||
      !isGrid(source.grid)
    )
      return false
    sourceMap.set(source.id, source as unknown as DraftSourceRecord)
    totalBytes +=
      source.blob.size + (source.originalBlob instanceof Blob ? source.originalBlob.size : 0)
  }
  if (totalBytes > MAX_DRAFT_BYTES) return false

  for (const [action, directions] of Object.entries(value.clips)) {
    if (!CREATOR_ACTIONS.includes(action as CreatorAction) || !isRecord(directions)) return false
    for (const [facing, clip] of Object.entries(directions)) {
      if (!CREATOR_FACINGS.includes(facing as CreatorFacing) || !isRecord(clip)) return false
      if ('mirrorOf' in clip) {
        if (
          (facing !== 'left' || clip.mirrorOf !== 'right') &&
          (facing !== 'right' || clip.mirrorOf !== 'left')
        )
          return false
        const target = directions[String(clip.mirrorOf)]
        if (!isRecord(target) || !Array.isArray(target.frames) || target.frames.length === 0)
          return false
        continue
      }
      if (!Array.isArray(clip.frames) || clip.frames.length < 1 || clip.frames.length > 4)
        return false
      for (const frame of clip.frames) {
        if (!isRecord(frame) || typeof frame.sourceId !== 'string') return false
        const source = sourceMap.get(frame.sourceId)
        if (
          !source ||
          !Number.isInteger(frame.cellIndex) ||
          Number(frame.cellIndex) < 0 ||
          Number(frame.cellIndex) >= source.grid.columns * source.grid.rows ||
          !Number.isInteger(frame.durationMs) ||
          Number(frame.durationMs) < 50 ||
          Number(frame.durationMs) > 1000
        )
          return false
      }
      if ('extra' in clip && clip.extra !== undefined) {
        if (clip.frames.length !== 4 || !Array.isArray(clip.extra) || clip.extra.length !== 4)
          return false
        for (let index = 0; index < 4; index += 1) {
          const frame: unknown = clip.extra[index]
          if (!isRecord(frame) || typeof frame.sourceId !== 'string') return false
          const source = sourceMap.get(frame.sourceId)
          if (
            !source ||
            !Number.isInteger(frame.cellIndex) ||
            Number(frame.cellIndex) < 0 ||
            Number(frame.cellIndex) >= source.grid.columns * source.grid.rows ||
            !Number.isInteger(frame.splitAtMs) ||
            Number(frame.splitAtMs) < 1 ||
            Number(frame.splitAtMs) >= clip.frames[index].durationMs
          )
            return false
        }
      }
    }
  }
  return true
}

const validSourceCrops = (
  sources: readonly { id: string; width: number; height: number; grid: GridSettings }[],
): boolean =>
  sources.every((source) =>
    gridCell(source.width, source.height, source.grid, source.grid.columns * source.grid.rows - 1),
  )

export {
  CREATOR_ACTIONS,
  CREATOR_FACINGS,
  MAX_DRAFT_SOURCES,
  MAX_DRAFT_BYTES,
  MAX_DRAFT_RGBA_BYTES,
  affectedClips,
  assignFrame,
  directClip,
  directFrames,
  emptyDraft,
  isCreatorDraftData,
  importEightCells,
  playbackFrames,
  removeSourceFrames,
  resolvedClip,
  sceneClip,
  setClip,
  validSourceCrops,
  type AssignedFrame,
  type AssignedExtraFrame,
  type CreatorAction,
  type CreatorClip,
  type CreatorClips,
  type CreatorDraftData,
  type CreatorFacing,
  type CreatorStyle,
  type DraftSourceRecord,
  type PlayedFrame,
}
