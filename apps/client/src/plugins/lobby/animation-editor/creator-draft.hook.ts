import { useDraftContext } from './creator-draft.state.ts'
import {
  createImportFiles,
  createToggleSourceOptimization,
  createGridActions,
} from './creator-draft-source.actions.ts'
import { createSave, createResume, createDeleteSaved } from './creator-draft-persistence.actions.ts'

const useCreatorDraft = (uid: string) => {
  const ctx = useDraftContext(uid)
  const { importFiles } = { importFiles: createImportFiles(ctx) }
  const toggleSourceOptimization = createToggleSourceOptimization(ctx)
  const { applyGrid, undoGrid, removeSource } = createGridActions(ctx)
  const save = createSave(ctx, uid)
  const resume = createResume(ctx, uid)
  const deleteSaved = createDeleteSaved(ctx, uid)
  const {
    draft,
    saved,
    dirty,
    loading,
    importing,
    saving,
    error,
    status,
    gridUndo,
    setError,
    setName,
    setPackageId,
    setPromptNotes,
    setVersionId,
    setStyle,
    setDisplayHeightTiles,
    setClips,
    setClipFor,
  } = ctx
  return {
    draft,
    saved,
    dirty,
    loading,
    importing,
    saving,
    error,
    status,
    gridUndo,
    setError,
    setName,
    setPackageId,
    setPromptNotes,
    setVersionId,
    setStyle,
    setDisplayHeightTiles,
    setClips,
    setClipFor,
    importFiles,
    toggleSourceOptimization,
    applyGrid,
    undoGrid,
    removeSource,
    save,
    resume,
    deleteSaved,
  }
}

export { useCreatorDraft }
export type { LiveDraft, LiveSource, GridUndo, DraftContext } from './creator-draft.state.ts'
