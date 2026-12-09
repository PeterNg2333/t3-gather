import { gridCell, type GridSettings } from './sprite-sheet.helper.ts'
import {
  CREATOR_ACTIONS,
  CREATOR_FACINGS,
  MAX_DRAFT_SOURCES,
  MAX_DRAFT_BYTES,
  MAX_DRAFT_RGBA_BYTES,
  type CreatorAction,
  type CreatorFacing,
  type CreatorStyle,
  type AssignedFrame,
  type AssignedExtraFrame,
  type DirectClip,
  type CreatorClip,
  type CreatorClips,
  type DraftSourceRecord,
  type CreatorDraftData,
} from './creator-draft.contract.ts'
import { isCreatorDraftData } from './creator-draft-validation.helper.ts'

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
  for (const candidateAction of action === 'idle' ? [action] : [action, 'idle' as const]) {
    const opposite: CreatorFacing | null =
      facing === 'left' ? 'right' : facing === 'right' ? 'left' : null
    const candidates: CreatorFacing[] = [facing, ...CREATOR_FACINGS]
    if (opposite) candidates.splice(1, 0, opposite)
    for (const direction of candidates) {
      const candidate = resolvedClip(clips, candidateAction, direction)
      if (!candidate?.frames.length) continue
      if (candidate.mirrored && direction !== facing && direction !== opposite) continue
      return {
        ...candidate,
        mirrored: direction === opposite ? !candidate.mirrored : candidate.mirrored,
        action: candidateAction,
        fallback: candidateAction !== action || direction !== facing,
      }
    }
  }
  return null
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
