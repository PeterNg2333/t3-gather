import {
  affectedClips,
  assignFrame,
  directClip,
  directFrames,
  importEightCells,
  playbackFrames,
  resolvedClip,
  type AssignedFrame,
  type AssignedExtraFrame,
  type CreatorAction,
  type CreatorFacing,
} from './creator-draft.helper.ts'
import { legacyImageFile } from './legacy-image-import.helper.ts'
import { timelineFrameStart, type GridSettings } from './sprite-sheet.helper.ts'

import type { WizardState } from './creator-wizard.state.ts'

const createSeek = (state: WizardState) => {
  const { setPlayheadMs, setPlaying } = state
  const seek = (timeMs: number) => {
    setPlaying(false)
    setPlayheadMs(timeMs)
  }

  return seek
}

const createSelectClip = (state: WizardState) => {
  const { setAction, setFacing, setPlayheadMs, setPlaying, setSelectEight, setConfirmation } = state
  const selectClip = (nextAction: CreatorAction, nextFacing: CreatorFacing) => {
    setAction(nextAction)
    setFacing(nextFacing)
    setConfirmation(null)
    setPlaying(false)
    setPlayheadMs(0)
    setSelectEight(false)
  }

  return selectClip
}

const createImportFiles = (state: WizardState) => {
  const { editor, setStep, setSelectedSourceId, setConfirmation } = state
  const importFiles = async (files: readonly File[]) => {
    const sourceId = await editor.importFiles(files)
    if (!sourceId) return
    setSelectedSourceId(sourceId)
    setStep('slice')
    setConfirmation(null)
  }

  return importFiles
}

const createImportCurrentImage = (state: WizardState) => {
  const {
    uid,
    ctx,
    editor,
    setStep,
    setSelectedSourceId,
    legacyBusy,
    setLegacyBusy,
    setLegacyStatus,
  } = state
  const importCurrentImage = async () => {
    const session = ctx.session.get()
    if (!session || session.me.uid !== uid || legacyBusy) return
    setLegacyBusy(true)
    setLegacyStatus('')
    try {
      const library = session.me.avatar.assetId
        ? await session.data.transact((transaction) =>
            transaction.get({ collection: 'assetLibraries', id: uid }),
          )
        : null
      if (ctx.session.get()?.me.uid !== uid) return
      const file = await legacyImageFile(session.me.avatar, library)
      if (ctx.session.get()?.me.uid !== uid) return
      const sourceId = await editor.importFiles([file], { singleFrame: true })
      if (!sourceId) return
      setSelectedSourceId(sourceId)
      setStep('slice')
      setLegacyStatus(
        'Imported as one frame. Assign it to Stand to start, then add other views if needed.',
      )
    } catch (cause) {
      setLegacyStatus(
        cause instanceof Error ? cause.message : 'Could not import the current image.',
      )
    } finally {
      setLegacyBusy(false)
    }
  }

  return importCurrentImage
}

const createApplyGrid = (state: WizardState) => {
  const { editor, setPlayheadMs, setPlaying, setConfirmation } = state
  const applyGrid = (targetId: string, nextGrid: GridSettings) => {
    editor.applyGrid(targetId, nextGrid)
    setPlaying(false)
    setPlayheadMs(0)
    setConfirmation(null)
  }

  return applyGrid
}

const createRequestGrid = (
  state: WizardState,
  applyGrid: (targetId: string, nextGrid: GridSettings) => void,
) => {
  const { editor, setConfirmation, source, draftGrid, changedGrid, validGrid } = state
  const requestGrid = () => {
    if (!source || !draftGrid || !validGrid || !changedGrid) return
    const affected = affectedClips(editor.draft.clips, source.id)
    if (affected.length)
      setConfirmation({ kind: 'grid', sourceId: source.id, grid: draftGrid, affected })
    else applyGrid(source.id, draftGrid)
  }

  return requestGrid
}

const createAddCell = (state: WizardState, seek: (timeMs: number) => void) => {
  const {
    editor,
    setStep,
    action,
    facing,
    previewMode,
    selectEight,
    setEightStart,
    source,
    frames,
    mirrored,
    currentFrame,
  } = state
  const addCell = (cellIndex: number) => {
    if (selectEight) {
      setEightStart(cellIndex)
      return
    }
    if (!source || mirrored) return
    const selected = currentFrame?.baseIndex ?? 0
    const direct = directClip(editor.draft.clips, action, facing)
    if (previewMode === 'eight' && currentFrame?.layer === 'extra' && direct?.extra) {
      const extra = [...direct.extra]
      extra[selected] = { ...extra[selected], sourceId: source.id, cellIndex }
      editor.setClipFor(action, facing, { frames: direct.frames, extra })
      return
    }
    const replaceIndex = frames.length >= 4 ? selected : -1
    const frame: AssignedFrame = {
      sourceId: source.id,
      cellIndex,
      durationMs: replaceIndex >= 0 ? frames[selected].durationMs : 125,
    }
    const next = assignFrame(editor.draft.clips, action, facing, frame, replaceIndex)
    editor.setClips(next)
    const nextFrames = playbackFrames(resolvedClip(next, action, facing), previewMode === 'eight')
    seek(
      timelineFrameStart(
        nextFrames,
        replaceIndex >= 0 ? replaceIndex * (nextFrames.length === 8 ? 2 : 1) : frames.length,
      ),
    )
    setStep('timeline')
  }

  return addCell
}

const createChangeFrames = (state: WizardState, seek: (timeMs: number) => void) => {
  const { editor, action, facing, previewMode } = state
  const changeFrames = (
    next: AssignedFrame[],
    index: number,
    extra?: AssignedExtraFrame[],
    layer: 'base' | 'extra' = 'base',
  ) => {
    editor.setClipFor(
      action,
      facing,
      next.length ? { frames: next, ...(next.length === 4 && extra ? { extra } : {}) } : null,
    )
    const nextFrames = playbackFrames(
      next.length ? { frames: next, extra } : null,
      previewMode === 'eight',
    )
    const targetIndex = nextFrames.length === 8 ? index * 2 + (layer === 'extra' ? 1 : 0) : index
    seek(
      nextFrames.length
        ? timelineFrameStart(nextFrames, Math.min(targetIndex, nextFrames.length - 1))
        : 0,
    )
  }

  return changeFrames
}

const createApplyEight = (state: WizardState, seek: (timeMs: number) => void) => {
  const { editor, setStep, setPreviewMode, setSelectEight, setConfirmation } = state
  const applyEight = (
    sourceId: string,
    start: number,
    order: 'interleaved' | 'base-first',
    targetAction: CreatorAction,
    targetFacing: CreatorFacing,
  ) => {
    editor.setClipFor(targetAction, targetFacing, importEightCells(sourceId, start, order))
    setPreviewMode('eight')
    setSelectEight(false)
    setConfirmation(null)
    seek(0)
    setStep('timeline')
  }

  return applyEight
}

const createRequestEight = (
  state: WizardState,
  applyEight: (
    sourceId: string,
    start: number,
    order: 'interleaved' | 'base-first',
    targetAction: CreatorAction,
    targetFacing: CreatorFacing,
  ) => void,
) => {
  const { editor, action, facing, eightStart, eightOrder, setConfirmation, source, mirrored } =
    state
  const requestEight = () => {
    if (!source || mirrored || eightStart + 8 > source.grid.columns * source.grid.rows) return
    if (directFrames(editor.draft.clips, action, facing).length)
      setConfirmation({
        kind: 'eight',
        action,
        facing,
        sourceId: source.id,
        start: eightStart,
        order: eightOrder,
      })
    else applyEight(source.id, eightStart, eightOrder, action, facing)
  }

  return requestEight
}

const createToggleMirror = (state: WizardState, seek: (timeMs: number) => void) => {
  const { editor, action, facing, setConfirmation, mirrored } = state
  const toggleMirror = () => {
    if (facing !== 'left' && facing !== 'right') return
    if (mirrored) {
      editor.setClipFor(action, facing, null)
      seek(0)
      return
    }
    const target = facing === 'left' ? 'right' : 'left'
    if (!directFrames(editor.draft.clips, action, target).length) {
      editor.setError(`Assign ${action} · ${target} frames before mirroring.`)
      return
    }
    if (directFrames(editor.draft.clips, action, facing).length)
      setConfirmation({ kind: 'mirror', action, facing, target })
    else editor.setClipFor(action, facing, { mirrorOf: target })
    seek(0)
  }

  return toggleMirror
}

const createRequestClose = (state: WizardState) => {
  const { editor, dialogRef, exportBusy, setPlaying, setConfirmation } = state
  const requestClose = () => {
    if (exportBusy.current) return
    setPlaying(false)
    if (editor.dirty) setConfirmation({ kind: 'close' })
    else dialogRef.current?.close()
  }

  return requestClose
}

const createRestore = (
  state: WizardState,
  selectClip: (action: CreatorAction, facing: CreatorFacing) => void,
) => {
  const { editor, setStep, setSelectedSourceId, setGridDraft, setConfirmation } = state
  const restore = async () => {
    const restored = await editor.resume()
    if (!restored) return
    setSelectedSourceId(null)
    setGridDraft(null)
    setStep('assign')
    selectClip('idle', 'down')
    setConfirmation(null)
  }

  return restore
}

const createConfirmChange = (
  state: WizardState,
  applyGrid: (targetId: string, nextGrid: GridSettings) => void,
  seek: (timeMs: number) => void,
  applyEight: (
    sourceId: string,
    start: number,
    order: 'interleaved' | 'base-first',
    targetAction: CreatorAction,
    targetFacing: CreatorFacing,
  ) => void,
  restore: () => Promise<void>,
) => {
  const { editor, setStep, setSelectedSourceId, confirmation, setConfirmation } = state
  const confirmChange = async () => {
    if (!confirmation) return
    if (confirmation.kind === 'grid') applyGrid(confirmation.sourceId, confirmation.grid)
    if (confirmation.kind === 'source') {
      editor.removeSource(confirmation.sourceId)
      setSelectedSourceId(null)
      if (editor.draft.sources.length === 1) setStep('import')
      seek(0)
      setConfirmation(null)
    }
    if (confirmation.kind === 'mirror') {
      editor.setClipFor(confirmation.action, confirmation.facing, { mirrorOf: confirmation.target })
      seek(0)
      setConfirmation(null)
    }
    if (confirmation.kind === 'eight')
      applyEight(
        confirmation.sourceId,
        confirmation.start,
        confirmation.order,
        confirmation.action,
        confirmation.facing,
      )
    if (confirmation.kind === 'resume') await restore()
    if (confirmation.kind === 'delete') {
      if (await editor.deleteSaved()) setConfirmation(null)
    }
  }

  return confirmChange
}

export {
  createSeek,
  createSelectClip,
  createImportFiles,
  createImportCurrentImage,
  createApplyGrid,
  createRequestGrid,
  createAddCell,
  createChangeFrames,
  createApplyEight,
  createRequestEight,
  createToggleMirror,
  createRequestClose,
  createRestore,
  createConfirmChange,
}
