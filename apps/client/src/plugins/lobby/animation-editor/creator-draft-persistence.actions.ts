import {
  MAX_DRAFT_RGBA_BYTES,
  isCreatorDraftData,
  validSourceCrops,
  type CreatorDraftData,
} from './creator-draft.helper.ts'
import { changeCreatorDraft, loadCreatorDraft } from './creator-draft.store.ts'
import { readSourceImage } from './source-image.helper.ts'
import type { DraftContext, LiveDraft, LiveSource } from './creator-draft.state.ts'

const loadSavedSources = async (
  sources: CreatorDraftData['sources'],
  currentGeneration: number,
  ctx: DraftContext,
  loaded: LiveSource[],
): Promise<boolean> => {
  for (const source of sources) {
    const file = new File([source.blob], source.name, { type: source.blob.type })
    const image = await readSourceImage(file)
    if (currentGeneration !== ctx.generation.current) {
      URL.revokeObjectURL(image.url)
      return false
    }
    ctx.urls.current.add(image.url)
    const originalFile = source.originalBlob
      ? new File([source.originalBlob], source.originalName ?? source.name, {
          type: source.originalBlob.type,
        })
      : null
    loaded.push({
      id: source.id,
      file,
      image,
      grid: source.grid,
      originalFile,
      backgroundRemoved: source.backgroundRemoved ?? false,
    })
  }
  return true
}

const validateRestoredSources = (loaded: readonly LiveSource[]): void => {
  if (
    !validSourceCrops(
      loaded.map((source) => ({
        id: source.id,
        width: source.image.width,
        height: source.image.height,
        grid: source.grid,
      })),
    )
  )
    throw new Error('A saved source grid no longer fits its image.')
  const rgbaBytes = loaded.reduce(
    (sum, source) => sum + source.image.width * source.image.height * 4,
    0,
  )
  if (rgbaBytes > MAX_DRAFT_RGBA_BYTES)
    throw new Error('Saved source images exceed the 64 MiB editor limit.')
}

const snapshotDraft = (draft: LiveDraft): CreatorDraftData => ({
  schemaVersion: 1,
  name: draft.name,
  packageId: draft.packageId,
  promptNotes: draft.promptNotes,
  versionId: draft.versionId,
  style: draft.style,
  displayHeightTiles: draft.displayHeightTiles,
  sources: draft.sources.map((source) => ({
    id: source.id,
    name: source.image.name,
    blob: source.file,
    grid: source.grid,
    ...(source.originalFile
      ? { originalBlob: source.originalFile, originalName: source.originalFile.name }
      : {}),
    ...(source.backgroundRemoved ? { backgroundRemoved: true } : {}),
  })),
  clips: draft.clips,
})

const createSave = (ctx: DraftContext, uid: string) => {
  const {
    saveBusy,
    importBusy,
    restoreBusy,
    loading,
    draft,
    setError,
    editGeneration,
    setSaving,
    saved,
    setSaved,
    setDirty,
    setStatus,
  } = ctx
  const save = async (): Promise<boolean> => {
    if (saveBusy.current || importBusy.current || restoreBusy.current || loading) return false
    if (!draft.sources.length) {
      setError('Import a source image before saving a draft.')
      return false
    }
    const snapshot = snapshotDraft(draft)
    if (
      !isCreatorDraftData(snapshot) ||
      !validSourceCrops(
        draft.sources.map((source) => ({
          id: source.id,
          width: source.image.width,
          height: source.image.height,
          grid: source.grid,
        })),
      )
    ) {
      setError('Draft has an invalid grid or frame assignment. Correct it before saving.')
      return false
    }
    const currentEdit = editGeneration.current
    saveBusy.current = true
    setSaving(true)
    setError('')
    try {
      const record = await changeCreatorDraft(uid, saved?.revision ?? 0, snapshot)
      if (!record) throw new Error('Could not save the draft.')
      setSaved({ revision: record.revision, savedAt: record.savedAt })
      if (currentEdit === editGeneration.current) {
        setDirty(false)
        setStatus('Draft saved on this device.')
        return true
      }
      setStatus('Earlier changes saved. Save again to include your latest edits.')
      return false
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the draft.')
      return false
    } finally {
      saveBusy.current = false
      setSaving(false)
    }
  }

  return save
}

const createResume = (ctx: DraftContext, uid: string) => {
  const {
    importBusy,
    saveBusy,
    restoreBusy,
    setLoading,
    setError,
    generation,
    draft,
    release,
    setDraft,
    setSaved,
    setDirty,
    setGridUndo,
    editGeneration,
    setStatus,
  } = ctx
  const resume = async (): Promise<boolean> => {
    if (importBusy.current || saveBusy.current || restoreBusy.current) return false
    restoreBusy.current = true
    setLoading(true)
    setError('')
    const currentGeneration = ++generation.current
    const loaded: LiveSource[] = []
    try {
      const record = await loadCreatorDraft(uid)
      if (currentGeneration !== generation.current) return false
      if (!record || !isCreatorDraftData(record.data))
        throw new Error('The saved draft is invalid or missing.')
      if (!(await loadSavedSources(record.data.sources, currentGeneration, ctx, loaded)))
        return false
      validateRestoredSources(loaded)
      for (const source of draft.sources) release(source.image.url)
      setDraft({
        name: record.data.name,
        packageId: record.data.packageId || `appearance-${crypto.randomUUID()}`,
        promptNotes: record.data.promptNotes ?? '',
        versionId: record.data.versionId,
        style: record.data.style,
        displayHeightTiles: record.data.displayHeightTiles ?? 1.5,
        sources: loaded,
        clips: record.data.clips,
      })
      setSaved({ revision: record.revision, savedAt: record.savedAt })
      setDirty(false)
      setGridUndo(null)
      editGeneration.current += 1
      setStatus('Saved draft restored.')
      return true
    } catch (cause) {
      for (const source of loaded) release(source.image.url)
      setError(cause instanceof Error ? cause.message : 'Could not restore the draft.')
      return false
    } finally {
      restoreBusy.current = false
      if (currentGeneration === generation.current) setLoading(false)
    }
  }

  return resume
}

const createDeleteSaved = (ctx: DraftContext, uid: string) => {
  const {
    saved,
    importBusy,
    saveBusy,
    restoreBusy,
    loading,
    setSaving,
    setError,
    setSaved,
    setDirty,
    draft,
    setStatus,
  } = ctx
  const deleteSaved = async (): Promise<boolean> => {
    if (!saved) return true
    if (importBusy.current || saveBusy.current || restoreBusy.current || loading) return false
    saveBusy.current = true
    setSaving(true)
    setError('')
    try {
      await changeCreatorDraft(uid, saved.revision, null)
      setSaved(null)
      setDirty(draft.sources.length > 0)
      setStatus('Saved draft deleted from this device.')
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete the saved draft.')
      return false
    } finally {
      saveBusy.current = false
      setSaving(false)
    }
  }

  return deleteSaved
}

export { createSave, createResume, createDeleteSaved }
