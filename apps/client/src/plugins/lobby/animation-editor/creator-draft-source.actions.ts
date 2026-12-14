import {
  MAX_DRAFT_BYTES,
  MAX_DRAFT_RGBA_BYTES,
  MAX_DRAFT_SOURCES,
  removeSourceFrames,
} from './creator-draft.helper.ts'
import { prepareSourceImage, readSourceImage } from './source-image.helper.ts'
import { suggestGrid, type GridSettings } from './sprite-sheet.helper.ts'
import type { DraftContext, LiveSource, GridUndo } from './creator-draft.state.ts'
import { APPEARANCE_LIMITS } from '@/shared/assets/appearance-package.dto.ts'

const canImportFiles = (ctx: DraftContext, files: readonly File[]): boolean => {
  const { importBusy, restoreBusy, saveBusy, loading, draft, setError } = ctx
  if (importBusy.current || restoreBusy.current || saveBusy.current || loading || !files.length)
    return false
  if (draft.sources.length + files.length > MAX_DRAFT_SOURCES) {
    setError(`A draft can hold up to ${MAX_DRAFT_SOURCES} source images.`)
    return false
  }
  const bytes = draft.sources.reduce(
    (sum, source) => sum + source.file.size + (source.originalFile?.size ?? 0),
    0,
  )
  if (bytes + files.reduce((sum, file) => sum + file.size, 0) > MAX_DRAFT_BYTES) {
    setError('Source images exceed the 32 MiB local draft limit.')
    return false
  }
  return true
}

const importStatus = (sources: readonly LiveSource[]): string => {
  const count = sources.filter((source) => source.backgroundRemoved).length
  const message = count
    ? `Removed the solid background from ${count} source image${count === 1 ? '' : 's'}. Review the transparent edges before saving.`
    : 'No solid background was detected. Review the source before assigning frames.'
  return `${message} Exported image groups are losslessly compressed first, then resized only if needed to fit ${APPEARANCE_LIMITS.payloadBytes / 1024} KiB each. Original images are kept.`
}

const createImportFiles = (ctx: DraftContext) => {
  const {
    importBusy,
    draft,
    setError,
    processing,
    setImporting,
    generation,
    urls,
    edit,
    setStatus,
    release,
  } = ctx
  const importFiles = async (
    files: readonly File[],
    options?: { singleFrame?: boolean },
  ): Promise<string | null> => {
    if (!canImportFiles(ctx, files)) return null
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
      edit((current) => ({
        ...current,
        name: current.name || added[0].image.name.replace(/\.[^.]+$/, '').slice(0, 80),
        sources: [...current.sources, ...added],
      }))
      setStatus(importStatus(added))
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

  return importFiles
}

const createToggleSourceOptimization = (ctx: DraftContext) => {
  const {
    draft,
    importBusy,
    restoreBusy,
    saveBusy,
    processing,
    setImporting,
    setError,
    generation,
    urls,
    edit,
    release,
    setStatus,
  } = ctx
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

  return toggleSourceOptimization
}

const createGridActions = (ctx: DraftContext) => {
  const { draft, gridUndo, edit, setGridUndo, release } = ctx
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

  return { applyGrid, undoGrid, removeSource }
}

export { createImportFiles, createToggleSourceOptimization, createGridActions }
