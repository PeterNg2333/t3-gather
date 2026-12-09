import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react'
import {
  emptyDraft,
  isCreatorDraftData,
  setClip,
  type CreatorAction,
  type CreatorClip,
  type CreatorClips,
  type CreatorFacing,
  type CreatorStyle,
} from './creator-draft.helper.ts'
import { loadCreatorDraft } from './creator-draft.store.ts'
import type { SourceImage } from './source-image.helper.ts'
import type { GridSettings } from './sprite-sheet.helper.ts'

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
    packageId: `appearance-${crypto.randomUUID()}`,
    promptNotes: draft.promptNotes ?? '',
    versionId: draft.versionId,
    style: draft.style,
    displayHeightTiles: draft.displayHeightTiles ?? 1.5,
    sources: [],
    clips: {},
  }
}

const useDraftLifecycle = (
  uid: string,
  urls: RefObject<Set<string>>,
  generation: RefObject<number>,
  processing: RefObject<AbortController | null>,
  setSaved: Dispatch<SetStateAction<SavedInfo | null>>,
  setError: Dispatch<SetStateAction<string>>,
  setLoading: Dispatch<SetStateAction<boolean>>,
) => {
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
  }, [uid, urls, generation, processing, setSaved, setError, setLoading])
}

const useDraftContext = (uid: string) => {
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

  useDraftLifecycle(uid, urls, generation, processing, setSaved, setError, setLoading)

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
    setDraft,
    setSaved,
    setDirty,
    setLoading,
    setImporting,
    setSaving,
    setError,
    setStatus,
    setGridUndo,
    urls,
    importBusy,
    processing,
    saveBusy,
    restoreBusy,
    generation,
    editGeneration,
    edit,
    release,
    setName,
    setPackageId,
    setPromptNotes,
    setVersionId,
    setStyle,
    setDisplayHeightTiles,
    setClips,
    setClipFor,
  }
}

type DraftContext = ReturnType<typeof useDraftContext>

export { useDraftContext }
export type { DraftContext, LiveSource, LiveDraft, GridUndo }
