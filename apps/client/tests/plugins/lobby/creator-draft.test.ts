import { describe, expect, test } from 'vitest'
import {
  affectedClips,
  assignFrame,
  emptyDraft,
  importEightCells,
  isCreatorDraftData,
  playbackFrames,
  removeSourceFrames,
  resolvedClip,
  sceneClip,
  setClip,
  validSourceCrops,
  type CreatorClips,
} from '@/plugins/lobby/animation-editor/creator-draft.helper.ts'
import { suggestGrid } from '@/plugins/lobby/animation-editor/sprite-sheet.helper.ts'
import {
  timelineDuration,
  timelineFrameAt,
} from '@/plugins/lobby/animation-editor/sprite-sheet.helper.ts'

const front = { sourceId: 'front', cellIndex: 0, durationMs: 125 }
const side = { sourceId: 'side', cellIndex: 2, durationMs: 150 }

describe('Creator multi-source draft', () => {
  test('keeps source references separate across actions and directions', () => {
    let clips: CreatorClips = {}
    clips = assignFrame(clips, 'idle', 'down', front, -1)
    clips = assignFrame(clips, 'walk', 'right', side, -1)
    clips = setClip(clips, 'walk', 'left', { mirrorOf: 'right' })

    expect(resolvedClip(clips, 'idle', 'down')).toEqual({ frames: [front], mirrored: false })
    expect(resolvedClip(clips, 'walk', 'left')).toEqual({ frames: [side], mirrored: true })
    expect(resolvedClip(clips, 'walk', 'up')).toBeNull()
    expect(affectedClips(clips, 'side')).toEqual(['walk · right', 'walk · left (mirror)'])
    expect(affectedClips(clips, 'front')).toEqual(['idle · down'])
  })

  test('re-slicing one source clears only its frames and dependent mirrors', () => {
    let clips: CreatorClips = {}
    clips = assignFrame(clips, 'walk', 'right', front, -1)
    clips = assignFrame(clips, 'walk', 'right', side, -1)
    clips = setClip(clips, 'walk', 'left', { mirrorOf: 'right' })
    const afterFront = removeSourceFrames(clips, 'front')
    expect(resolvedClip(afterFront, 'walk', 'right')?.frames).toEqual([side])
    expect(resolvedClip(afterFront, 'walk', 'left')?.mirrored).toBe(true)
    const afterSide = removeSourceFrames(afterFront, 'side')
    expect(resolvedClip(afterSide, 'walk', 'right')).toBeNull()
    expect(resolvedClip(afterSide, 'walk', 'left')).toBeNull()
    expect(resolvedClip(clips, 'walk', 'right')?.frames).toEqual([front, side])
    expect(resolvedClip(setClip(clips, 'walk', 'right', null), 'walk', 'left')).toBeNull()
  })

  test('saved draft accepts incomplete coverage but rejects broken references and mirror cycles', () => {
    const source = {
      id: 'front',
      name: 'front.png',
      blob: new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])]),
      grid: suggestGrid(776, 945),
    }
    const draft = {
      ...emptyDraft(),
      name: 'Dragon',
      sources: [source],
      clips: { idle: { down: { frames: [front] } } },
    }
    expect(isCreatorDraftData(draft)).toBe(true)
    expect(isCreatorDraftData({ ...draft, clips: { idle: { down: { frames: [side] } } } })).toBe(
      false,
    )
    expect(
      isCreatorDraftData({
        ...draft,
        clips: { walk: { left: { mirrorOf: 'right' }, right: { mirrorOf: 'left' } } },
      }),
    ).toBe(false)
    expect(isCreatorDraftData({ ...draft, sources: [source, source] })).toBe(false)
    expect(
      isCreatorDraftData({ ...draft, clips: { idle: { down: { frames: Array(5).fill(front) } } } }),
    ).toBe(false)
    expect(
      isCreatorDraftData({
        ...draft,
        clips: { idle: { down: { frames: [{ ...front, durationMs: 0 }] } } },
      }),
    ).toBe(false)
    expect(
      isCreatorDraftData({
        ...draft,
        clips: { idle: { down: { frames: [{ ...front, durationMs: 1000 }] } } },
      }),
    ).toBe(true)
  })

  test('checks saved crop geometry before restoring it', () => {
    expect(
      validSourceCrops([{ id: 'front', width: 776, height: 945, grid: suggestGrid(776, 945) }]),
    ).toBe(true)
    expect(
      validSourceCrops([{ id: 'front', width: 3, height: 3, grid: suggestGrid(776, 945) }]),
    ).toBe(false)
  })

  test('validates retained originals within the local draft byte budget', () => {
    const source = {
      id: 'front',
      name: 'front.png',
      blob: new Blob(['processed']),
      originalBlob: new Blob(['original']),
      originalName: 'front.jpeg',
      backgroundRemoved: true,
      grid: suggestGrid(776, 945),
    }
    const draft = { ...emptyDraft(), sources: [source] }
    expect(isCreatorDraftData(draft)).toBe(true)
    expect(
      isCreatorDraftData({ ...draft, sources: [{ ...source, originalBlob: undefined }] }),
    ).toBe(false)
    expect(
      isCreatorDraftData({ ...draft, sources: [{ ...source, originalBlob: 'not an image' }] }),
    ).toBe(false)
  })

  test('imports authored eight cells in either order and preserves base timing', () => {
    const interleaved = importEightCells('front', 3, 'interleaved')
    const baseFirst = importEightCells('front', 3, 'base-first')
    expect(interleaved.frames.map((frame) => frame.cellIndex)).toEqual([3, 5, 7, 9])
    expect(interleaved.extra?.map((frame) => frame.cellIndex)).toEqual([4, 6, 8, 10])
    expect(baseFirst.frames.map((frame) => frame.cellIndex)).toEqual([3, 4, 5, 6])
    expect(baseFirst.extra?.map((frame) => frame.cellIndex)).toEqual([7, 8, 9, 10])
    const four = playbackFrames(interleaved, false)
    const eight = playbackFrames(interleaved, true)
    expect(four).toHaveLength(4)
    expect(eight).toHaveLength(8)
    expect(eight.map((frame) => frame.durationMs)).toEqual([62, 63, 62, 63, 62, 63, 62, 63])
    expect(timelineDuration(four)).toBe(timelineDuration(eight))
    expect(timelineFrameAt(four, 125)).toBe(1)
    expect(eight[timelineFrameAt(eight, 125)].baseIndex).toBe(1)
  })

  test('keeps old drafts valid and checks complete extra references and split times', () => {
    const source = {
      id: 'front',
      name: 'front.png',
      blob: new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])]),
      grid: suggestGrid(776, 945),
    }
    const clip = importEightCells('front', 0, 'interleaved')
    const draft = { ...emptyDraft(), sources: [source], clips: { walk: { down: clip } } }
    expect(isCreatorDraftData(draft)).toBe(true)
    expect(isCreatorDraftData({ ...draft, displayHeightTiles: undefined })).toBe(true)
    expect(isCreatorDraftData({ ...draft, displayHeightTiles: 3 })).toBe(true)
    expect(isCreatorDraftData({ ...draft, displayHeightTiles: 3.1 })).toBe(false)
    expect(
      isCreatorDraftData({
        ...draft,
        clips: { walk: { down: { frames: clip.frames, extra: clip.extra?.slice(0, 3) } } },
      }),
    ).toBe(false)
    expect(
      isCreatorDraftData({
        ...draft,
        clips: {
          walk: {
            down: {
              frames: clip.frames,
              extra: clip.extra?.map((frame, index) =>
                index === 0 ? { ...frame, splitAtMs: 125 } : frame,
              ),
            },
          },
        },
      }),
    ).toBe(false)
    expect(
      isCreatorDraftData({
        ...draft,
        clips: {
          walk: {
            down: {
              frames: clip.frames,
              extra: clip.extra?.map((frame, index) =>
                index === 0 ? { ...frame, sourceId: 'missing' } : frame,
              ),
            },
          },
        },
      }),
    ).toBe(false)
  })

  test('source removal drops the whole extra layer and reports dependent mirrors', () => {
    const clip = importEightCells('front', 0, 'interleaved')
    const mixed = {
      ...clip,
      extra: clip.extra?.map((frame, index) =>
        index === 0 ? { ...frame, sourceId: 'between' } : frame,
      ),
    }
    let clips: CreatorClips = setClip({}, 'walk', 'right', mixed)
    clips = setClip(clips, 'walk', 'left', { mirrorOf: 'right' })
    expect(affectedClips(clips, 'between')).toEqual(['walk · right', 'walk · left (mirror)'])
    const after = removeSourceFrames(clips, 'between')
    expect(resolvedClip(after, 'walk', 'right')?.frames).toHaveLength(4)
    expect(resolvedClip(after, 'walk', 'right')?.extra).toBeUndefined()
    expect(resolvedClip(after, 'walk', 'left')?.mirrored).toBe(true)
  })

  test('scene preview reuses assigned artwork and mirrors side views', () => {
    const clips = setClip({}, 'idle', 'right', { frames: [side] })
    expect(sceneClip(clips, 'typing', 'right')).toMatchObject({
      action: 'idle',
      fallback: true,
      frames: [side],
    })
    expect(sceneClip(clips, 'typing', 'up')).toMatchObject({
      action: 'idle',
      fallback: true,
      frames: [side],
    })
    expect(sceneClip(clips, 'walk', 'left')).toMatchObject({ mirrored: true, frames: [side] })
    expect(sceneClip({}, 'idle', 'down')).toBeNull()
    expect(sceneClip(clips, 'idle', 'right')).toMatchObject({ fallback: false })
    const leftOnly = setClip({}, 'idle', 'left', { frames: [side] })
    const mirroredRight = setClip(leftOnly, 'idle', 'right', { mirrorOf: 'left' })
    expect(sceneClip(mirroredRight, 'idle', 'down')).toMatchObject({
      frames: [side],
      mirrored: false,
    })
  })
})
