import { useEffect, useRef, useState } from 'react'
import {
  MAX_DRAFT_BYTES,
  MAX_DRAFT_RGBA_BYTES,
  MAX_DRAFT_SOURCES,
  emptyDraft,
  isCreatorDraftData,
  removeSourceFrames,
  setClip,
  validSourceCrops,
  type CreatorAction,
  type CreatorClip,
  type CreatorClips,
  type CreatorDraftData,
  type CreatorFacing,
  type CreatorStyle,
} from './creator-draft.helper.ts'
import { changeCreatorDraft, loadCreatorDraft } from './creator-draft.store.ts'
import { prepareSourceImage, readSourceImage, type SourceImage } from './source-image.helper.ts'
import type { GridSettings } from './sprite-sheet.helper.ts'
import { suggestGrid } from './sprite-sheet.helper.ts'

interface LiveSource {
  id: string
  file: File
  image: SourceImage
  grid: GridSettings
  originalFile: File | null
  backgroundRemoved: boolean
}

interface LiveDraft {
  name: string
  packageId: string
  promptNotes: string
  versionId: string
  style: CreatorStyle
  displayHeightTiles: number
  sources: LiveSource[]
  clips: CreatorClips
}

interface SavedInfo {
  revision: number
  savedAt: number
}

interface GridUndo {
  sourceId: string
  grid: GridSettings
  clips: CreatorClips
}

const newLiveDraft = (): LiveDraft => {
  const draft = emptyDraft()
  return {
    name: draft.name,
    packageId: draft.packageId ?? '',
    promptNotes: draft.promptNotes ?? '',
    versionId: draft.versionId,
    style: draft.style,
    displayHeightTiles: draft.displayHeightTiles ?? 1.5,
    sources: [],
    clips: {},
  }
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

const useCreatorDraft = (uid: string) => {
  const [draft, setDraft] = useState<LiveDraft>(newLiveDraft)
  const [saved, setSaved] = useState<SavedInfo | null>(null)
  const [dirty, setDirty] = useState(false)
  const [loading, setLoading] = useState(true)
  const [importing, setImporting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [gridUndo, setGridUndo] = useState<GridUndo | null>(null)
  const urls = useRef(new Set<string>())
  const importBusy = useRef(false)
  const processing = useRef<AbortController | null>(null)
  const saveBusy = useRef(false)
  const restoreBusy = useRef(false)
  const generation = useRef(0)
  const editGeneration = useRef(0)

  useEffect(() => {
    let active = true
    const trackedUrls = urls.current
    void loadCreatorDraft(uid)
      .then((record) => {
        if (!active) return
        if (record) {
          setSaved({ revision: record.revision, savedAt: record.savedAt })
          if (!isCreatorDraftData(record.data))
            setError('Saved draft is invalid. Delete it to start over.')
        }
      })
      .catch((cause: unknown) => {
        if (active)
          setError(cause instanceof Error ? cause.message : 'Local storage is unavailable.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      generation.current += 1
      processing.current?.abort()
      for (const url of trackedUrls) URL.revokeObjectURL(url)
      trackedUrls.clear()
    }
  }, [uid])

  const release = (url: string) => {
    if (!urls.current.delete(url)) return
    URL.revokeObjectURL(url)
  }

  const edit = (change: (current: LiveDraft) => LiveDraft) => {
    editGeneration.current += 1
    setDraft(change)
    setDirty(true)
    setStatus('')
    setGridUndo(null)
  }

  const setName = (name: string) => edit((current) => ({ ...current, name }))
  const setPackageId = (packageId: string) => edit((current) => ({ ...current, packageId }))
  const setPromptNotes = (promptNotes: string) => edit((current) => ({ ...current, promptNotes }))
  const setVersionId = (versionId: string) => edit((current) => ({ ...current, versionId }))
  const setStyle = (style: CreatorStyle) => edit((current) => ({ ...current, style }))
  const setDisplayHeightTiles = (displayHeightTiles: number) =>
    edit((current) => ({ ...current, displayHeightTiles }))
  const setClips = (clips: CreatorClips) => edit((current) => ({ ...current, clips }))
  const setClipFor = (action: CreatorAction, facing: CreatorFacing, clip: CreatorClip | null) =>
    edit((current) => ({ ...current, clips: setClip(current.clips, action, facing, clip) }))

  const importFiles = async (
    files: readonly File[],
    options?: { singleFrame?: boolean },
  ): Promise<string | null> => {
    if (importBusy.current || restoreBusy.current || saveBusy.current || loading || !files.length)
      return null
    if (draft.sources.length + files.length > MAX_DRAFT_SOURCES) {
      setError(`A draft can hold up to ${MAX_DRAFT_SOURCES} source images.`)
      return null
    }
    const bytes = draft.sources.reduce(
      (sum, source) => sum + source.file.size + (source.originalFile?.size ?? 0),
      0,
    )
    if (bytes + files.reduce((sum, file) => sum + file.size, 0) > MAX_DRAFT_BYTES) {
      setError('Source images exceed the 32 MiB local draft limit.')
      return null
    }
    importBusy.current = true
    const controller = new AbortController()
    processing.current = controller
    setImporting(true)
    setError('')
    const currentGeneration = generation.current
    const added: LiveSource[] = []
    try {
      for (const file of files) {
        const prepared = await prepareSourceImage(file, controller.signal)
        const { image } = prepared
        if (currentGeneration !== generation.current) {
          URL.revokeObjectURL(image.url)
          return null
        }
        urls.current.add(image.url)
        added.push({
          id: crypto.randomUUID(),
          ...prepared,
          grid: options?.singleFrame
            ? { columns: 1, rows: 1, marginX: 0, marginY: 0, gapX: 0, gapY: 0 }
            : suggestGrid(image.width, image.height),
        })
      }
      const storedBytes = [...draft.sources, ...added].reduce(
        (sum, source) => sum + source.file.size + (source.originalFile?.size ?? 0),
        0,
      )
      if (storedBytes > MAX_DRAFT_BYTES)
        throw new Error('Processed images and original copies exceed the 32 MiB draft limit.')
      const rgbaBytes = [...draft.sources, ...added].reduce(
        (sum, source) => sum + source.image.width * source.image.height * 4,
        0,
      )
      if (rgbaBytes > MAX_DRAFT_RGBA_BYTES)
        throw new Error('Decoded source images exceed the 64 MiB editor limit.')
      edit((current) => ({ ...current, sources: [...current.sources, ...added] }))
      const removedCount = added.filter((source) => source.backgroundRemoved).length
      setStatus(
        removedCount
          ? `Removed the solid background from ${removedCount} source image${removedCount === 1 ? '' : 's'}. Review the transparent edges before saving.`
          : 'No solid background was detected. Review the source before assigning frames.',
      )
      return added[0].id
    } catch (cause) {
      for (const source of added) release(source.image.url)
      if (currentGeneration === generation.current)
        setError(cause instanceof Error ? cause.message : 'Could not import images.')
      return null
    } finally {
      importBusy.current = false
      if (processing.current === controller) processing.current = null
      if (currentGeneration === generation.current) setImporting(false)
    }
  }

  const toggleSourceOptimization = async (sourceId: string): Promise<void> => {
    const source = draft.sources.find((item) => item.id === sourceId)
    if (!source || importBusy.current || restoreBusy.current || saveBusy.current) return
    importBusy.current = true
    const controller = new AbortController()
    processing.current = controller
    setImporting(true)
    setError('')
    const currentGeneration = generation.current
    try {
      const prepared = source.originalFile
        ? {
            file: source.originalFile,
            image: await readSourceImage(source.originalFile),
            originalFile: null,
            backgroundRemoved: false,
          }
        : await prepareSourceImage(source.file, controller.signal)
      if (currentGeneration !== generation.current) {
        URL.revokeObjectURL(prepared.image.url)
        return
      }
      const storedBytes = draft.sources.reduce(
        (sum, item) =>
          sum +
          (item.id === sourceId ? prepared.file.size : item.file.size) +
          (item.id === sourceId
            ? (prepared.originalFile?.size ?? 0)
            : (item.originalFile?.size ?? 0)),
        0,
      )
      if (storedBytes > MAX_DRAFT_BYTES) {
        URL.revokeObjectURL(prepared.image.url)
        throw new Error('Processed image and original copy exceed the 32 MiB draft limit.')
      }
      urls.current.add(prepared.image.url)
      edit((current) => ({
        ...current,
        sources: current.sources.map((item) =>
          item.id === sourceId ? { ...item, ...prepared } : item,
        ),
      }))
      release(source.image.url)
      setStatus(
        source.originalFile
          ? 'Original image restored. Auto process is available again.'
          : prepared.backgroundRemoved
            ? 'Solid background removed. Review the transparent edges before saving.'
            : prepared.originalFile
              ? 'No solid background was detected; the smaller lossless PNG was kept.'
              : 'No solid background was detected; the original image was kept.',
      )
    } catch (cause) {
      if (currentGeneration === generation.current)
        setError(cause instanceof Error ? cause.message : 'Could not process this source image.')
    } finally {
      importBusy.current = false
      if (processing.current === controller) processing.current = null
      if (currentGeneration === generation.current) setImporting(false)
    }
  }

  const applyGrid = (sourceId: string, grid: GridSettings) => {
    const source = draft.sources.find((item) => item.id === sourceId)
    if (!source) return
    const previous: GridUndo = { sourceId, grid: source.grid, clips: draft.clips }
    edit((current) => ({
      ...current,
      sources: current.sources.map((item) => (item.id === sourceId ? { ...item, grid } : item)),
      clips: removeSourceFrames(current.clips, sourceId),
    }))
    setGridUndo(previous)
  }

  const undoGrid = () => {
    if (!gridUndo) return
    const undo = gridUndo
    edit((current) => ({
      ...current,
      sources: current.sources.map((item) =>
        item.id === undo.sourceId ? { ...item, grid: undo.grid } : item,
      ),
      clips: undo.clips,
    }))
  }

  const removeSource = (sourceId: string) => {
    const source = draft.sources.find((item) => item.id === sourceId)
    if (!source) return
    edit((current) => ({
      ...current,
      sources: current.sources.filter((item) => item.id !== sourceId),
      clips: removeSourceFrames(current.clips, sourceId),
    }))
    release(source.image.url)
  }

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
      for (const source of record.data.sources) {
        const file = new File([source.blob], source.name, { type: source.blob.type })
        const image = await readSourceImage(file)
        if (currentGeneration !== generation.current) {
          URL.revokeObjectURL(image.url)
          return false
        }
        urls.current.add(image.url)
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
      if (
        loaded.reduce((sum, source) => sum + source.image.width * source.image.height * 4, 0) >
        MAX_DRAFT_RGBA_BYTES
      )
        throw new Error('Saved source images exceed the 64 MiB editor limit.')
      for (const source of draft.sources) release(source.image.url)
      setDraft({
        name: record.data.name,
        packageId: record.data.packageId ?? '',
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

export { useCreatorDraft, type LiveDraft, type LiveSource }
