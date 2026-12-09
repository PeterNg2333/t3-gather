import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { LobbyService } from '../lobby.service.ts'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  Download,
  Eye,
  FlipHorizontal2,
  ImagePlus,
  Play,
  PackageCheck,
  RotateCcw,
  Save,
  Scissors,
  Trash2,
  UserRoundCheck,
  X,
} from 'lucide-react'
import {
  CREATOR_ACTIONS,
  CREATOR_FACINGS,
  affectedClips,
  assignFrame,
  directClip,
  directFrames,
  importEightCells,
  playbackFrames,
  resolvedClip,
  sceneClip,
  type AssignedFrame,
  type AssignedExtraFrame,
  type CreatorAction,
  type CreatorFacing,
} from './creator-draft.helper.ts'
import { CreatorTimeline } from './CreatorTimeline.tsx'
import { CreatorScenePreview } from './CreatorScenePreview.tsx'
import { CreatorCutoutPreview } from './CreatorCutoutPreview.tsx'
import { FramePreview, SheetGrid } from './CreatorSheet.tsx'
import { useCreatorDraft } from './creator-draft.hook.ts'
import {
  buildCreatorPackage,
  compareCreatorVersion,
  exportProblems,
  type CreatorPackage,
} from './creator-package.helper.ts'
import type { LiveDraft } from './creator-draft.hook.ts'
import { legacyImageFile } from './legacy-image-import.helper.ts'
import {
  AppearanceManifestSchema,
  validateAppearanceManifest,
  type AppearanceManifest,
} from '@/shared/assets/appearance-package.dto.ts'
import {
  gridCell,
  suggestGrid,
  timelineDuration,
  timelineFrameAt,
  timelineFrameStart,
  type GridSettings,
} from './sprite-sheet.helper.ts'

type Step = 'import' | 'slice' | 'assign' | 'timeline' | 'scene' | 'review'
type Confirmation =
  | { kind: 'grid'; sourceId: string; grid: GridSettings; affected: string[] }
  | { kind: 'source'; sourceId: string; affected: string[] }
  | { kind: 'mirror'; action: CreatorAction; facing: 'left' | 'right'; target: 'left' | 'right' }
  | {
      kind: 'eight'
      action: CreatorAction
      facing: CreatorFacing
      sourceId: string
      start: number
      order: 'interleaved' | 'base-first'
    }
  | { kind: 'resume' | 'delete' | 'close' }

const steps: { id: Step; label: string; icon: typeof ImagePlus }[] = [
  { id: 'import', label: 'Import', icon: ImagePlus },
  { id: 'slice', label: 'Slice', icon: Scissors },
  { id: 'assign', label: 'Assign', icon: Check },
  { id: 'timeline', label: 'Timeline', icon: Play },
  { id: 'scene', label: 'Scene', icon: Eye },
  { id: 'review', label: 'Check and export', icon: PackageCheck },
]

const facingIcons = { down: ArrowDown, up: ArrowUp, right: ArrowRight, left: ArrowLeft }
const iconButton =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-35'
const field =
  'w-full min-w-0 rounded-lg border border-white/10 bg-black/25 px-2 py-1 text-sm text-white'
const EMPTY_FRAMES: AssignedFrame[] = []

const PackageThumbnail = ({ blob, pixelated }: { blob: Blob; pixelated: boolean }) => {
  const imageRef = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(blob)
    if (imageRef.current) imageRef.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return (
    <img
      ref={imageRef}
      alt="Package thumbnail"
      className="size-20 rounded-lg border border-white/10 bg-slate-800 object-contain"
      style={{ imageRendering: pixelated ? 'pixelated' : 'auto' }}
    />
  )
}

const CreatorWizard = ({
  uid,
  ctx,
  lobby,
  onClose,
}: {
  uid: string
  ctx: KernelContext
  lobby: LobbyService
  onClose(): void
}) => {
  const editor = useCreatorDraft(uid)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const baselineInputRef = useRef<HTMLInputElement>(null)
  const exportBusy = useRef(false)
  const opener = useRef<HTMLElement | null>(null)
  const [step, setStep] = useState<Step>('import')
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null)
  const [gridDraft, setGridDraft] = useState<{ sourceId: string; grid: GridSettings } | null>(null)
  const [action, setAction] = useState<(typeof CREATOR_ACTIONS)[number]>('idle')
  const [facing, setFacing] = useState<CreatorFacing>('down')
  const [playheadMs, setPlayheadMs] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [previewMode, setPreviewMode] = useState<'four' | 'eight'>('four')
  const [selectEight, setSelectEight] = useState(false)
  const [eightStart, setEightStart] = useState(0)
  const [eightOrder, setEightOrder] = useState<'interleaved' | 'base-first'>('interleaved')
  const [behindDesk, setBehindDesk] = useState(false)
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [prepared, setPrepared] = useState<{ draft: LiveDraft; result: CreatorPackage } | null>(
    null,
  )
  const [exporting, setExporting] = useState(false)
  const [personalBusy, setPersonalBusy] = useState(false)
  const [personalStatus, setPersonalStatus] = useState('')
  const [promptCopied, setPromptCopied] = useState(false)
  const [legacyBusy, setLegacyBusy] = useState(false)
  const [legacyStatus, setLegacyStatus] = useState('')
  const [baseline, setBaseline] = useState<AppearanceManifest | null>(null)
  const verified = prepared?.draft === editor.draft ? prepared.result : null
  const blockers = step === 'review' ? exportProblems(editor.draft) : []
  const matchingBaseline = baseline?.packageId === editor.draft.packageId ? baseline : null
  const comparison =
    verified && matchingBaseline ? compareCreatorVersion(verified.manifest, matchingBaseline) : null
  const sameVersionConflict = comparison?.sameVersionConflict ?? false

  useEffect(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal()
    return () => opener.current?.focus()
  }, [])

  useEffect(() => {
    if (!editor.dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [editor.dirty])

  const source =
    editor.draft.sources.find((item) => item.id === selectedSourceId) ?? editor.draft.sources[0]
  const draftGrid =
    source && gridDraft?.sourceId === source.id ? gridDraft.grid : (source?.grid ?? null)
  const setDraftGrid = (grid: GridSettings | null) =>
    setGridDraft(source && grid ? { sourceId: source.id, grid } : null)

  const clip =
    step === 'scene'
      ? sceneClip(editor.draft.clips, action, facing)
      : resolvedClip(editor.draft.clips, action, facing)
  const frames = clip?.frames ?? EMPTY_FRAMES
  const displayFrames = playbackFrames(clip, previewMode === 'eight')
  const mirrored = clip?.mirrored ?? false
  const duration = timelineDuration(displayFrames)
  const activeFrame = timelineFrameAt(displayFrames, playheadMs)
  const currentFrame = activeFrame >= 0 ? displayFrames[activeFrame] : null
  const frameSource = editor.draft.sources.find((item) => item.id === currentFrame?.sourceId)
  const sourceNames = Object.fromEntries(
    editor.draft.sources.map((item) => [item.id, item.image.name]),
  )
  const changedGrid = Boolean(
    source &&
    draftGrid &&
    (Object.keys(source.grid) as (keyof GridSettings)[]).some(
      (key) => source.grid[key] !== draftGrid[key],
    ),
  )
  const validGrid = Boolean(
    source &&
    draftGrid &&
    draftGrid.columns <= 16 &&
    draftGrid.rows <= 16 &&
    gridCell(
      source.image.width,
      source.image.height,
      draftGrid,
      draftGrid.columns * draftGrid.rows - 1,
    ),
  )

  useEffect(() => {
    if (!playing || activeFrame < 0) return
    const nextStart =
      timelineFrameStart(displayFrames, activeFrame) + displayFrames[activeFrame].durationMs
    const timer = window.setTimeout(
      () => setPlayheadMs(nextStart >= duration ? 0 : nextStart),
      Math.max(1, nextStart - playheadMs),
    )
    return () => window.clearTimeout(timer)
  }, [activeFrame, displayFrames, duration, playheadMs, playing])

  const seek = (timeMs: number) => {
    setPlaying(false)
    setPlayheadMs(timeMs)
  }

  const selectClip = (nextAction: typeof action, nextFacing: CreatorFacing) => {
    setAction(nextAction)
    setFacing(nextFacing)
    setConfirmation(null)
    setPlaying(false)
    setPlayheadMs(0)
    setSelectEight(false)
  }

  const importFiles = async (files: readonly File[]) => {
    const sourceId = await editor.importFiles(files)
    if (!sourceId) return
    setSelectedSourceId(sourceId)
    setStep('slice')
    setConfirmation(null)
  }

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
        'Imported as one frame. Assign its real direction and add the missing views before export.',
      )
    } catch (cause) {
      setLegacyStatus(
        cause instanceof Error ? cause.message : 'Could not import the current image.',
      )
    } finally {
      setLegacyBusy(false)
    }
  }

  const applyGrid = (targetId: string, nextGrid: GridSettings) => {
    editor.applyGrid(targetId, nextGrid)
    setPlaying(false)
    setPlayheadMs(0)
    setConfirmation(null)
  }

  const requestGrid = () => {
    if (!source || !draftGrid || !validGrid || !changedGrid) return
    const affected = affectedClips(editor.draft.clips, source.id)
    if (affected.length)
      setConfirmation({ kind: 'grid', sourceId: source.id, grid: draftGrid, affected })
    else applyGrid(source.id, draftGrid)
  }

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

  const changeFrames = (next: AssignedFrame[], index: number, extra?: AssignedExtraFrame[]) => {
    editor.setClipFor(
      action,
      facing,
      next.length ? { frames: next, ...(next.length === 4 && extra ? { extra } : {}) } : null,
    )
    const nextFrames = playbackFrames(
      next.length ? { frames: next, extra } : null,
      previewMode === 'eight',
    )
    seek(
      nextFrames.length
        ? timelineFrameStart(
            nextFrames,
            Math.min(index * (nextFrames.length === 8 ? 2 : 1), nextFrames.length - 1),
          )
        : 0,
    )
  }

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

  const requestClose = () => {
    if (exportBusy.current) return
    setPlaying(false)
    if (editor.dirty) setConfirmation({ kind: 'close' })
    else dialogRef.current?.close()
  }

  const restore = async () => {
    const restored = await editor.resume()
    if (!restored) return
    setSelectedSourceId(null)
    setGridDraft(null)
    setStep('assign')
    selectClip('idle', 'down')
    setConfirmation(null)
  }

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

  const nextStep = () => {
    const index = steps.findIndex((item) => item.id === step)
    if (index < steps.length - 1) setStep(steps[index + 1].id)
  }
  const previousStep = () => {
    const index = steps.findIndex((item) => item.id === step)
    if (index > 0) setStep(steps[index - 1].id)
  }

  const checkPackage = async () => {
    if (blockers.length || exportBusy.current || editor.importing || editor.saving) return
    exportBusy.current = true
    setExporting(true)
    editor.setError('')
    try {
      const draft = editor.draft
      const result = await buildCreatorPackage(draft)
      setPrepared({ draft, result })
    } catch (cause) {
      setPrepared(null)
      editor.setError(cause instanceof Error ? cause.message : 'Could not prepare the package.')
    } finally {
      exportBusy.current = false
      setExporting(false)
    }
  }

  const downloadPackage = () => {
    if (!verified || sameVersionConflict) return
    const url = URL.createObjectURL(verified.blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${verified.manifest.packageId}-${verified.manifest.versionId}.zip`
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }

  const applyPrivateAppearance = async () => {
    const service = ctx.session.get()?.personalAppearance
    if (!verified || !service || personalBusy) return
    setPersonalBusy(true)
    setPersonalStatus('')
    editor.setError('')
    try {
      await service.publish(
        verified.manifest,
        verified.manifest.payloads.map((payload) => {
          const blob = verified.payloadBlobs.get(payload.id)
          if (!blob) throw new Error(`${payload.id} is missing from the prepared package.`)
          return { id: payload.id, blob }
        }),
      )
      setPersonalStatus('Personal appearance applied.')
    } catch (cause) {
      editor.setError(cause instanceof Error ? cause.message : 'Could not apply this appearance.')
    } finally {
      setPersonalBusy(false)
    }
  }

  const loadBaseline = async (file: File | undefined) => {
    if (!file) return
    if (file.size > 64 * 1024) {
      setBaseline(null)
      editor.setError('Previous manifest must be 64 KiB or smaller.')
      return
    }
    try {
      const parsed: unknown = JSON.parse(await file.text())
      const result = AppearanceManifestSchema.safeParse(parsed)
      if (
        !result.success ||
        validateAppearanceManifest(parsed).length ||
        result.data.source !== 'official'
      )
        throw new Error('Choose a valid official appearance manifest.')
      if (result.data.packageId !== editor.draft.packageId)
        throw new Error('Previous manifest has a different package ID.')
      setBaseline(result.data)
      editor.setError('')
    } catch (cause) {
      setBaseline(null)
      editor.setError(
        cause instanceof Error ? cause.message : 'Could not read the previous manifest.',
      )
    }
  }

  const copyPrompt = async () => {
    const prompt = [
      `Create a ${editor.draft.style} character sprite sheet for ${editor.draft.name || 'my character'}.`,
      'Keep the same character, scale, palette and foot position in every frame.',
      'Provide front, back and side views. The other side may be mirrored if clothes and held objects allow it.',
      'For idle and walk, provide four separate frames per direction in a regular grid.',
      'Use a transparent background. Keep the entire character and attached effects inside each cell.',
      'Do not add labels, borders or a backdrop.',
      editor.draft.promptNotes.trim(),
    ]
      .filter(Boolean)
      .join('\n')
    try {
      await navigator.clipboard.writeText(prompt)
      setPromptCopied(true)
      editor.setError('')
    } catch {
      editor.setError('Clipboard is unavailable. Copy the prompt from a supported browser.')
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="Creator wizard"
      onClose={onClose}
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault()
        requestClose()
      }}
      className="bottom-[var(--gather-safe-bottom)] m-auto h-[min(700px,calc(var(--gather-page-height)-1rem))] max-h-none w-[min(1100px,calc(100vw-1rem))] max-w-none overflow-hidden rounded-2xl border border-white/15 bg-(--surface) p-0 text-(--text) shadow-2xl backdrop:bg-slate-950/75"
    >
      <div className="flex h-full min-h-0 flex-col">
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
          <h2 className="text-sm font-semibold">Creator · local draft</h2>
          <button
            type="button"
            className={iconButton}
            aria-label="Close wizard"
            title="Close wizard"
            disabled={exporting}
            onClick={requestClose}
          >
            <X size={18} aria-hidden />
          </button>
        </header>
        <div
          inert={editor.loading || exporting || Boolean(confirmation)}
          aria-busy={editor.loading || exporting}
          className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[max-content_max-content_max-content] overflow-y-auto md:grid-cols-[52px_minmax(0,1fr)_230px] md:grid-rows-1 md:overflow-hidden"
        >
          <nav
            aria-label="Creator steps"
            className="flex gap-1 border-b border-white/10 p-2 md:flex-col md:border-r md:border-b-0"
          >
            {steps.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={`${iconButton} ${step === id ? 'border-sky-400/60 bg-sky-400/20 text-sky-200' : ''}`}
                disabled={
                  (!editor.draft.sources.length && id !== 'import') ||
                  (changedGrid &&
                    (id === 'assign' || id === 'timeline' || id === 'scene' || id === 'review'))
                }
                aria-label={label}
                title={label}
                aria-current={step === id ? 'step' : undefined}
                onClick={() => setStep(id)}
              >
                <Icon size={18} aria-hidden />
              </button>
            ))}
          </nav>
          <main className="min-h-0 p-3 sm:p-4 md:overflow-y-auto">
            {legacyStatus && (
              <p role="status" className="mb-3 text-xs">
                {legacyStatus}
              </p>
            )}
            {step === 'review' && (
              <section className="space-y-4" aria-label="Package review">
                <div className="flex items-center gap-3">
                  {verified ? (
                    <PackageThumbnail
                      blob={verified.thumbnail}
                      pixelated={editor.draft.style === 'pixel'}
                    />
                  ) : (
                    <div className="flex size-20 items-center justify-center rounded-lg border border-white/10 bg-white/5">
                      <ImagePlus size={24} aria-hidden />
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="truncate font-medium">
                      {editor.draft.name || 'Untitled package'}
                    </h3>
                    <p className="break-all text-xs">
                      {editor.draft.packageId || 'Package ID missing'} · {editor.draft.versionId}
                    </p>
                    <p className="text-xs">
                      {editor.draft.style} · {editor.draft.sources.length} sources
                    </p>
                  </div>
                </div>
                {blockers.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-rose-400/30 bg-rose-400/5 p-3">
                    <h4 className="text-sm font-medium text-rose-200">Fix before export</h4>
                    <ul className="list-disc space-y-1 pl-5 text-xs text-rose-200">
                      {blockers.map((problem) => (
                        <li key={problem}>{problem}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="grid gap-2 sm:grid-cols-2" aria-label="Source images">
                  {editor.draft.sources.map((item) => (
                    <div
                      key={item.id}
                      className="min-w-0 rounded-lg border border-white/10 bg-white/5 p-2 text-xs"
                    >
                      <p className="truncate font-medium" title={item.image.name}>
                        {item.image.name}
                      </p>
                      <p>
                        Current {Math.ceil(item.file.size / 1024)} KiB
                        {item.originalFile
                          ? ` · original ${Math.ceil(item.originalFile.size / 1024)} KiB`
                          : ''}
                      </p>
                      <p>
                        {item.backgroundRemoved
                          ? 'Background removed · compare before export'
                          : 'Review transparency and edges'}
                      </p>
                    </div>
                  ))}
                </div>
                {verified && (
                  <div className="grid gap-2 sm:grid-cols-2" aria-label="Package size">
                    {(
                      [
                        ['Base PNG', verified.stats.baseBytes],
                        ['Extra PNG', verified.stats.extraBytes],
                        ['Thumbnail', verified.stats.thumbnailBytes],
                        ['Sources', verified.stats.sourceBytes],
                        ['Manifest', verified.stats.manifestBytes],
                        ['ZIP download', verified.stats.zipBytes],
                        ['Base decoded', verified.stats.decodedBaseBytes],
                        ['All decoded', verified.stats.decodedTotalBytes],
                      ] as const
                    ).map(([label, bytes]) => (
                      <div
                        key={label}
                        className="flex justify-between gap-2 rounded-lg bg-white/5 px-3 py-2 text-xs"
                      >
                        <span>{label}</span>
                        <strong>{(bytes / 1024).toFixed(1)} KiB</strong>
                      </div>
                    ))}
                  </div>
                )}
                <div
                  className="space-y-2 rounded-lg border border-white/10 p-3 text-xs"
                  aria-label="Version comparison"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="flex-1 text-sm font-medium">Version comparison</h4>
                    <button
                      type="button"
                      className="rounded-lg bg-white/10 px-2 py-1.5"
                      onClick={() => baselineInputRef.current?.click()}
                    >
                      Select previous manifest
                    </button>
                    {baseline && (
                      <button
                        type="button"
                        className={iconButton}
                        aria-label="Clear previous manifest"
                        title="Clear previous manifest"
                        onClick={() => setBaseline(null)}
                      >
                        <X size={14} aria-hidden />
                      </button>
                    )}
                  </div>
                  {matchingBaseline ? (
                    <p>
                      {matchingBaseline.versionId} → {editor.draft.versionId}
                      {comparison
                        ? ` · ${comparison.changedDirections.length} direction clips changed · ${comparison.changedPayloads} image payloads changed`
                        : ' · check package to see changes'}
                    </p>
                  ) : (
                    <p>
                      No previous version selected. Compare against the published package during PR
                      review.
                    </p>
                  )}
                  {sameVersionConflict && (
                    <p role="alert" className="text-rose-300">
                      This version ID already exists with different content. Enter a new version
                      before export.
                    </p>
                  )}
                </div>
                <p className="text-xs">
                  Export creates a local package for review. Gallery publication happens through a
                  PR.
                </p>
              </section>
            )}
            {step === 'import' && (
              <div className="space-y-3">
                {editor.saved && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-400/30 bg-sky-400/10 p-2 text-sm">
                    <span className="flex-1">
                      {editor.saved.revision ? 'Saved draft on this device' : 'Invalid saved draft'}
                    </span>
                    <button
                      type="button"
                      className="rounded bg-sky-400 px-2 py-1 text-slate-950"
                      disabled={!editor.saved.revision || editor.loading || editor.importing}
                      onClick={() =>
                        editor.dirty ? setConfirmation({ kind: 'resume' }) : void restore()
                      }
                    >
                      Resume
                    </button>
                    <button
                      type="button"
                      className={iconButton}
                      aria-label="Delete saved draft"
                      title="Delete saved draft"
                      onClick={() => setConfirmation({ kind: 'delete' })}
                    >
                      <Trash2 size={16} aria-hidden />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  className="flex min-h-40 w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-white/25 bg-white/5 p-5 hover:border-sky-400 disabled:opacity-40"
                  disabled={editor.importing || editor.loading}
                  aria-label="Add source images"
                  onClick={() => inputRef.current?.click()}
                  onDragOver={(event: DragEvent<HTMLButtonElement>) => event.preventDefault()}
                  onDrop={(event: DragEvent<HTMLButtonElement>) => {
                    event.preventDefault()
                    void importFiles(Array.from(event.dataTransfer.files))
                  }}
                >
                  <ImagePlus size={32} aria-hidden />
                  <span>
                    {editor.importing ? 'Processing images…' : 'Drop images or choose files'}
                  </span>
                </button>
                {(ctx.session.get()?.me.avatar.assetId ||
                  ctx.session.get()?.me.avatar.customImageUrl) && (
                  <button
                    type="button"
                    className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm hover:bg-white/15 disabled:opacity-40"
                    disabled={legacyBusy || editor.importing || editor.loading}
                    onClick={() => void importCurrentImage()}
                  >
                    {legacyBusy ? 'Importing current image…' : 'Import my current image'}
                  </button>
                )}
                <div className="grid gap-2 sm:grid-cols-2">
                  {editor.draft.sources.map((item) => (
                    <div
                      key={item.id}
                      className={`flex min-w-0 items-center gap-2 rounded-lg border p-2 ${source?.id === item.id ? 'border-sky-400/60 bg-sky-400/10' : 'border-white/10 bg-white/5'}`}
                    >
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        title={item.image.name}
                        onClick={() => {
                          setSelectedSourceId(item.id)
                          setStep('slice')
                          setConfirmation(null)
                        }}
                      >
                        <img
                          src={item.image.url}
                          alt=""
                          className="size-10 shrink-0 rounded object-contain"
                        />
                        <span className="min-w-0 truncate text-sm">{item.image.name}</span>
                      </button>
                      <button
                        type="button"
                        className={iconButton}
                        aria-label={`Remove ${item.image.name}`}
                        title="Remove source"
                        onClick={() =>
                          setConfirmation({
                            kind: 'source',
                            sourceId: item.id,
                            affected: affectedClips(editor.draft.clips, item.id),
                          })
                        }
                      >
                        <Trash2 size={15} aria-hidden />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {source && step !== 'import' && step !== 'review' && (
              <div className="flex min-h-full flex-col items-center gap-3">
                <div className="flex w-full items-center gap-1 overflow-x-auto pb-1">
                  {editor.draft.sources.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`max-w-32 shrink-0 truncate rounded-lg px-2 py-1 text-xs ${item.id === source.id ? 'bg-sky-400/20 text-sky-200' : 'bg-white/10'}`}
                      title={item.image.name}
                      onClick={() => {
                        setSelectedSourceId(item.id)
                        setConfirmation(null)
                      }}
                    >
                      {item.image.name}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={iconButton}
                    aria-label="Add source image"
                    title="Add source image"
                    onClick={() => inputRef.current?.click()}
                  >
                    <ImagePlus size={16} aria-hidden />
                  </button>
                </div>
                {(step === 'assign' || step === 'timeline' || step === 'scene') && (
                  <div className="flex w-full flex-wrap items-center gap-1 text-xs">
                    <div
                      role="group"
                      aria-label="Preview frames"
                      className="flex rounded-lg border border-white/10 p-0.5"
                    >
                      {(['four', 'eight'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          className={`rounded px-2 py-1 ${previewMode === mode ? 'bg-sky-400/20 text-sky-200' : ''}`}
                          aria-pressed={previewMode === mode}
                          onClick={() => setPreviewMode(mode)}
                        >
                          {mode === 'four' ? '4 frames' : '8 frames'}
                        </button>
                      ))}
                    </div>
                    {previewMode === 'eight' && !clip?.extra && (
                      <span>Extra frames unavailable; playing base frames.</span>
                    )}
                    {step !== 'scene' && (
                      <button
                        type="button"
                        className={`ml-auto rounded-lg border px-2 py-1 ${selectEight ? 'border-sky-300 bg-sky-400/20' : 'border-white/15 bg-white/5'}`}
                        aria-pressed={selectEight}
                        disabled={mirrored}
                        onClick={() => setSelectEight(!selectEight)}
                      >
                        Import 8
                      </button>
                    )}
                  </div>
                )}
                {selectEight && step !== 'scene' && step !== 'slice' && (
                  <div className="flex w-full flex-wrap items-end gap-2 rounded-lg border border-sky-400/30 bg-sky-400/5 p-2 text-xs">
                    <label>
                      Order
                      <select
                        className={field}
                        value={eightOrder}
                        onChange={(event) =>
                          setEightOrder(
                            event.target.value === 'base-first' ? 'base-first' : 'interleaved',
                          )
                        }
                      >
                        <option value="interleaved">Base, between, repeat</option>
                        <option value="base-first">4 base, then 4 between</option>
                      </select>
                    </label>
                    <span>
                      Choose first cell on sheet · cells {eightStart + 1}–{eightStart + 8}
                    </span>
                    <button
                      type="button"
                      className="rounded bg-sky-400 px-2 py-1.5 text-slate-950 disabled:opacity-40"
                      disabled={mirrored || eightStart + 8 > source.grid.columns * source.grid.rows}
                      onClick={requestEight}
                    >
                      Use 8 cells
                    </button>
                    {eightStart + 8 > source.grid.columns * source.grid.rows && (
                      <span role="alert">Eight cells must fit within this grid.</span>
                    )}
                  </div>
                )}
                {(step === 'assign' || step === 'timeline') && (
                  <FramePreview
                    source={frameSource?.image ?? null}
                    grid={frameSource?.grid ?? null}
                    frame={currentFrame}
                    frameNumber={activeFrame + 1}
                    mirrored={mirrored}
                    pixelated={editor.draft.style === 'pixel'}
                  />
                )}
                {step === 'scene' && (
                  <CreatorScenePreview
                    ctx={ctx}
                    lobby={lobby}
                    input={{
                      frame: currentFrame,
                      source: frameSource ?? null,
                      facing,
                      mirrored,
                      pixelated: editor.draft.style === 'pixel',
                      heightTiles: editor.draft.displayHeightTiles,
                      behindObject: behindDesk,
                    }}
                    onHeightTiles={editor.setDisplayHeightTiles}
                    onBehindObject={setBehindDesk}
                    status={
                      clip
                        ? 'fallback' in clip && clip.fallback
                          ? `Missing ${action} · ${facing}; previewing idle · ${facing}`
                          : `${action} · ${facing}${mirrored ? ' · mirrored' : ''}`
                        : `Missing ${action} · ${facing}; showing placeholder avatar`
                    }
                  />
                )}
                {step === 'slice' && source.backgroundRemoved && source.originalFile && (
                  <CreatorCutoutPreview
                    key={source.id}
                    originalFile={source.originalFile}
                    processed={source.image}
                    pixelated={editor.draft.style === 'pixel'}
                    busy={editor.importing || editor.saving}
                    onRestore={() => void editor.toggleSourceOptimization(source.id)}
                  />
                )}
                {step !== 'scene' && (
                  <SheetGrid
                    source={source.image}
                    sourceId={source.id}
                    grid={step === 'slice' && validGrid && draftGrid ? draftGrid : source.grid}
                    frames={displayFrames}
                    pixelated={editor.draft.style === 'pixel'}
                    locked={mirrored || step === 'slice'}
                    lockReason={
                      mirrored
                        ? 'Use own frames to edit this direction'
                        : 'Open Assign to choose cells'
                    }
                    selectingEight={selectEight}
                    eightStart={eightStart}
                    onCell={addCell}
                  />
                )}
                {(step === 'assign' || step === 'timeline') && !frames.length && (
                  <p role="status" className="text-sm">
                    Select an action and direction, then choose cells.
                  </p>
                )}
                {(step === 'timeline' || step === 'scene') && (
                  <CreatorTimeline
                    frames={displayFrames}
                    sourceNames={sourceNames}
                    activeFrame={activeFrame}
                    playheadMs={playheadMs}
                    duration={duration}
                    playing={playing}
                    onPlay={setPlaying}
                    onSeek={seek}
                  />
                )}
              </div>
            )}
          </main>
          <aside
            aria-label="Creator settings"
            className="min-h-0 space-y-3 border-t border-white/10 p-3 md:overflow-y-auto md:border-t-0 md:border-l"
          >
            {step === 'review' && (
              <section className="space-y-2" aria-label="Direction coverage">
                <h3 className="text-sm font-medium">Required directions</h3>
                {(['idle', 'walk'] as const).map((requiredAction) => (
                  <div key={requiredAction} className="space-y-1">
                    <p className="text-xs font-medium">{requiredAction}</p>
                    <div className="flex gap-1">
                      {CREATOR_FACINGS.map((direction) => {
                        const Icon = facingIcons[direction]
                        const assigned = Boolean(
                          resolvedClip(editor.draft.clips, requiredAction, direction)?.frames
                            .length,
                        )
                        const isMirror = Boolean(
                          editor.draft.clips[requiredAction]?.[direction] &&
                          'mirrorOf' in editor.draft.clips[requiredAction][direction],
                        )
                        return (
                          <span
                            key={direction}
                            title={`${requiredAction} · ${direction}: ${assigned ? (isMirror ? 'mirrored' : 'assigned') : 'missing'}`}
                            aria-label={`${requiredAction} ${direction} ${assigned ? (isMirror ? 'mirrored' : 'assigned') : 'missing'}`}
                            className={`flex size-9 items-center justify-center rounded-lg border ${assigned ? 'border-emerald-400/40 text-emerald-300' : 'border-rose-400/40 text-rose-300'}`}
                          >
                            <Icon size={16} aria-hidden />
                          </span>
                        )
                      })}
                    </div>
                  </div>
                ))}
                <p className="text-xs">
                  Check generates lossless PNG assets and validates the actual encoded sizes. It
                  keeps the draft and original images.
                </p>
              </section>
            )}
            {step === 'import' && (
              <section className="space-y-2" aria-label="Draft details">
                <label className="block text-xs">
                  Name
                  <input
                    className={field}
                    maxLength={80}
                    value={editor.draft.name}
                    onChange={(event) => {
                      editor.setName(event.target.value)
                      setPromptCopied(false)
                    }}
                  />
                </label>
                <label className="block text-xs">
                  Package ID
                  <input
                    className={field}
                    maxLength={64}
                    placeholder="e.g. studio-avatar"
                    value={editor.draft.packageId}
                    onChange={(event) => editor.setPackageId(event.target.value)}
                  />
                </label>
                <label className="block text-xs">
                  Version
                  <input
                    className={field}
                    maxLength={64}
                    value={editor.draft.versionId}
                    onChange={(event) => editor.setVersionId(event.target.value)}
                  />
                </label>
                <label className="block text-xs">
                  Style
                  <select
                    className={field}
                    value={editor.draft.style}
                    onChange={(event) => {
                      editor.setStyle(event.target.value === 'smooth' ? 'smooth' : 'pixel')
                      setPromptCopied(false)
                    }}
                  >
                    <option value="pixel">Pixel</option>
                    <option value="smooth">Smooth</option>
                  </select>
                </label>
                <p className="text-xs">PNG, JPEG, WebP · up to 8 sources / 32 MiB</p>
                <details className="rounded-lg border border-white/10 p-2 text-xs">
                  <summary className="cursor-pointer">Prompt helper</summary>
                  <label className="mt-2 block">
                    Your style or character details
                    <textarea
                      className={`${field} mt-1 min-h-20 resize-y`}
                      maxLength={1000}
                      value={editor.draft.promptNotes}
                      onChange={(event) => {
                        editor.setPromptNotes(event.target.value)
                        setPromptCopied(false)
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="mt-2 inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1.5"
                    onClick={() => void copyPrompt()}
                  >
                    <Copy size={14} aria-hidden /> {promptCopied ? 'Copied' : 'Copy prompt'}
                  </button>
                  <p className="mt-2">
                    Your notes stay in this local draft and are not included in the exported
                    package.
                  </p>
                </details>
              </section>
            )}
            {source && step === 'slice' && draftGrid && (
              <section className="space-y-2" aria-label="Grid settings">
                <div className="flex items-center justify-between">
                  <h3 className="min-w-0 truncate text-sm font-medium" title={source.image.name}>
                    {source.image.name}
                  </h3>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      className={iconButton}
                      aria-label={
                        source.originalFile ? 'Restore original image' : 'Auto process image'
                      }
                      title={
                        source.originalFile
                          ? `${source.backgroundRemoved ? 'Background removed' : 'Lossless PNG'} · original ${Math.ceil(source.originalFile.size / 1024)} KiB, current ${Math.ceil(source.file.size / 1024)} KiB · restore original`
                          : 'Auto remove solid background and compress without quality loss'
                      }
                      disabled={editor.importing || editor.saving}
                      onClick={() => void editor.toggleSourceOptimization(source.id)}
                    >
                      {source.originalFile ? (
                        <RotateCcw size={16} aria-hidden />
                      ) : (
                        <Scissors size={16} aria-hidden />
                      )}
                    </button>
                    <button
                      type="button"
                      className={iconButton}
                      aria-label="Reset suggested grid"
                      title="Reset suggested grid"
                      onClick={() =>
                        setDraftGrid(suggestGrid(source.image.width, source.image.height))
                      }
                    >
                      <RotateCcw size={16} aria-hidden />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['columns', 'rows', 'marginX', 'marginY', 'gapX', 'gapY'] as const).map(
                    (key) => (
                      <label key={key} className="text-xs">
                        {
                          {
                            columns: 'Columns',
                            rows: 'Rows',
                            marginX: 'Left/right',
                            marginY: 'Top/bottom',
                            gapX: 'Column gap',
                            gapY: 'Row gap',
                          }[key]
                        }
                        <input
                          type="number"
                          className={field}
                          min={key === 'columns' || key === 'rows' ? 1 : 0}
                          max={key === 'columns' || key === 'rows' ? 16 : 4096}
                          value={draftGrid[key]}
                          onChange={(event) => {
                            setDraftGrid({
                              ...draftGrid,
                              [key]: Number.isFinite(event.target.valueAsNumber)
                                ? event.target.valueAsNumber
                                : 0,
                            })
                            setConfirmation(null)
                          }}
                        />
                      </label>
                    ),
                  )}
                </div>
                {!validGrid && (
                  <p role="alert" className="text-xs text-rose-300">
                    Grid does not fit this image.
                  </p>
                )}
                <button
                  type="button"
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-400 px-3 py-2 text-sm text-slate-950 disabled:opacity-40"
                  disabled={!validGrid || !changedGrid}
                  onClick={requestGrid}
                >
                  <Check size={16} aria-hidden /> Apply grid
                </button>
                {editor.gridUndo?.sourceId === source.id && (
                  <button
                    type="button"
                    className="flex items-center gap-2 text-sm"
                    onClick={() => {
                      editor.undoGrid()
                      setGridDraft(null)
                      seek(0)
                    }}
                  >
                    <RotateCcw size={16} aria-hidden /> Undo grid change
                  </button>
                )}
              </section>
            )}
            {(step === 'assign' || step === 'timeline' || step === 'scene') && (
              <section className="space-y-3" aria-label="Action and direction">
                <label className="block text-xs">
                  Action
                  <select
                    className={field}
                    value={action}
                    onChange={(event) => selectClip(event.target.value as typeof action, facing)}
                  >
                    {CREATOR_ACTIONS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex gap-1" role="group" aria-label="Direction">
                  {CREATOR_FACINGS.map((item) => {
                    const Icon = facingIcons[item]
                    const complete = Boolean(
                      resolvedClip(editor.draft.clips, action, item)?.frames.length,
                    )
                    return (
                      <button
                        key={item}
                        type="button"
                        className={`${iconButton} relative ${facing === item ? 'border-sky-400/60 bg-sky-400/20 text-sky-200' : ''}`}
                        aria-label={`${item} direction${complete ? ', assigned' : ', missing'}`}
                        title={`${item} · ${complete ? 'assigned' : 'missing'}`}
                        aria-pressed={facing === item}
                        onClick={() => selectClip(action, item)}
                      >
                        <Icon size={17} aria-hidden />
                        <span
                          className={`absolute right-1 bottom-1 size-1.5 rounded-full ${complete ? 'bg-emerald-400' : 'bg-rose-400'}`}
                        />
                      </button>
                    )
                  })}
                </div>
                <p role="status" className="text-xs">
                  {step === 'scene' && clip && 'fallback' in clip && clip.fallback
                    ? `Missing ${action} · ${facing}; idle fallback`
                    : frames.length
                      ? `${action} · ${facing} · ${displayFrames.length} frame${displayFrames.length === 1 ? '' : 's'}${mirrored ? ' · mirrored' : ''}`
                      : `Missing ${action} · ${facing}`}
                </p>
                {(facing === 'left' || facing === 'right') && (
                  <button
                    type="button"
                    className="flex items-center gap-2 rounded-lg bg-white/10 px-2 py-1.5 text-xs"
                    aria-label={
                      mirrored
                        ? 'Remove mirror'
                        : `Mirror ${facing === 'left' ? 'right' : 'left'} frames`
                    }
                    title={
                      mirrored
                        ? 'Remove mirror'
                        : `Mirror ${facing === 'left' ? 'right' : 'left'} frames`
                    }
                    onClick={toggleMirror}
                  >
                    <FlipHorizontal2 size={16} aria-hidden />
                    {mirrored ? 'Use own frames' : `Mirror ${facing === 'left' ? 'right' : 'left'}`}
                  </button>
                )}
                {mirrored && (
                  <p className="text-xs">Choose “Use own frames” to edit this direction.</p>
                )}
                {step === 'timeline' && currentFrame && !mirrored && (
                  <div className="space-y-2 border-t border-white/10 pt-2 text-xs">
                    <p className="break-all">
                      {sourceNames[currentFrame.sourceId]} · cell {currentFrame.cellIndex + 1}
                    </p>
                    <label className="block">
                      {currentFrame.layer === 'extra' ? 'Split after (ms)' : 'Base duration (ms)'}
                      <input
                        className={field}
                        type="number"
                        min={currentFrame.layer === 'extra' ? 1 : 50}
                        max={1000}
                        value={
                          currentFrame.layer === 'extra'
                            ? (clip?.extra?.[currentFrame.baseIndex]?.splitAtMs ?? 1)
                            : frames[currentFrame.baseIndex].durationMs
                        }
                        onChange={(event) => {
                          const value = event.target.valueAsNumber
                          if (!Number.isInteger(value)) return
                          if (currentFrame.layer === 'extra') {
                            if (
                              !clip?.extra ||
                              value < 1 ||
                              value >= frames[currentFrame.baseIndex].durationMs
                            )
                              return
                            const extra = [...clip.extra]
                            extra[currentFrame.baseIndex] = {
                              ...extra[currentFrame.baseIndex],
                              splitAtMs: value,
                            }
                            changeFrames([...frames], currentFrame.baseIndex, extra)
                            return
                          }
                          if (value < 50 || value > 1000) return
                          const next = [...frames]
                          next[currentFrame.baseIndex] = {
                            ...next[currentFrame.baseIndex],
                            durationMs: value,
                          }
                          const extra = clip?.extra?.map((item, index) =>
                            index === currentFrame.baseIndex && item.splitAtMs >= value
                              ? { ...item, splitAtMs: Math.max(1, Math.floor(value / 2)) }
                              : item,
                          )
                          changeFrames(next, currentFrame.baseIndex, extra)
                        }}
                      />
                    </label>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        className={iconButton}
                        disabled={currentFrame.baseIndex === 0}
                        aria-label="Move frame left"
                        title="Move frame left"
                        onClick={() => {
                          const next = [...frames]
                          const index = currentFrame.baseIndex
                          ;[next[index - 1], next[index]] = [next[index], next[index - 1]]
                          const extra = clip?.extra ? [...clip.extra] : undefined
                          if (extra)
                            [extra[index - 1], extra[index]] = [extra[index], extra[index - 1]]
                          changeFrames(next, index - 1, extra)
                        }}
                      >
                        <ArrowLeft size={16} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={iconButton}
                        disabled={currentFrame.baseIndex === frames.length - 1}
                        aria-label="Move frame right"
                        title="Move frame right"
                        onClick={() => {
                          const next = [...frames]
                          const index = currentFrame.baseIndex
                          ;[next[index], next[index + 1]] = [next[index + 1], next[index]]
                          const extra = clip?.extra ? [...clip.extra] : undefined
                          if (extra)
                            [extra[index], extra[index + 1]] = [extra[index + 1], extra[index]]
                          changeFrames(next, index + 1, extra)
                        }}
                      >
                        <ArrowRight size={16} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={iconButton}
                        aria-label={
                          currentFrame.layer === 'extra'
                            ? 'Remove extra frame layer'
                            : 'Remove frame'
                        }
                        title={
                          currentFrame.layer === 'extra'
                            ? 'Remove extra frame layer'
                            : 'Remove frame'
                        }
                        onClick={() => {
                          if (currentFrame.layer === 'extra')
                            changeFrames([...frames], currentFrame.baseIndex)
                          else
                            changeFrames(
                              frames.filter((_, index) => index !== currentFrame.baseIndex),
                              currentFrame.baseIndex,
                            )
                        }}
                      >
                        <Trash2 size={16} aria-hidden />
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}
          </aside>
        </div>
        {(editor.error || editor.status || confirmation) && (
          <div className="max-h-32 shrink-0 overflow-y-auto border-t border-white/10 bg-slate-900 px-3 py-2 text-sm">
            {editor.error && (
              <p role="alert" className="text-rose-300">
                {editor.error}
              </p>
            )}
            {editor.status && (
              <p role="status" className="text-emerald-300">
                {editor.status}
              </p>
            )}
            {confirmation && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1">
                  {confirmation.kind === 'grid'
                    ? `Re-slicing clears these assignments: ${confirmation.affected.join(', ')}.`
                    : confirmation.kind === 'source'
                      ? `Remove source? Affected: ${confirmation.affected.length ? confirmation.affected.join(', ') : 'none'}.`
                      : confirmation.kind === 'mirror'
                        ? `Replace ${confirmation.action} · ${confirmation.facing} with a mirror?`
                        : confirmation.kind === 'eight'
                          ? `Replace ${confirmation.action} · ${confirmation.facing} with eight cells from this source? Existing frames will be replaced.`
                          : confirmation.kind === 'resume'
                            ? 'Discard unsaved changes and restore the saved draft?'
                            : confirmation.kind === 'delete'
                              ? 'Delete the saved draft on this device?'
                              : 'Unsaved changes will be lost. Saved draft stays on this device.'}
                </span>
                {confirmation.kind === 'close' ? (
                  <>
                    <button
                      type="button"
                      className="rounded bg-sky-400 px-2 py-1 text-slate-950"
                      disabled={editor.saving || editor.importing}
                      onClick={async () => {
                        if (await editor.save()) dialogRef.current?.close()
                      }}
                    >
                      Save and close
                    </button>
                    <button
                      type="button"
                      className="rounded bg-rose-400 px-2 py-1 text-slate-950"
                      disabled={editor.saving || editor.loading}
                      onClick={() => dialogRef.current?.close()}
                    >
                      Discard changes
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="rounded bg-sky-400 px-2 py-1 text-slate-950"
                    disabled={editor.saving || editor.importing || editor.loading}
                    onClick={() => void confirmChange()}
                  >
                    Confirm
                  </button>
                )}
                <button
                  type="button"
                  disabled={editor.saving || editor.loading}
                  onClick={() => {
                    if (confirmation.kind === 'grid') setDraftGrid(source?.grid ?? null)
                    setConfirmation(null)
                  }}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-white/10 px-3 py-2">
          {personalStatus && (
            <output role="status" className="mr-auto text-xs text-emerald-300">
              {personalStatus}
            </output>
          )}
          {step === 'review' && verified && ctx.session.get()?.personalAppearance && (
            <button
              type="button"
              className={iconButton}
              aria-label="Use as my personal appearance"
              title="Use as my personal appearance"
              disabled={personalBusy || exporting || sameVersionConflict}
              onClick={() => void applyPrivateAppearance()}
            >
              <UserRoundCheck size={17} aria-hidden />
            </button>
          )}
          <button
            type="button"
            className={iconButton}
            aria-label="Save draft"
            title="Save draft"
            disabled={
              !editor.draft.sources.length ||
              editor.saving ||
              editor.importing ||
              editor.loading ||
              Boolean(confirmation) ||
              exporting
            }
            onClick={() => void editor.save()}
          >
            <Save size={17} aria-hidden />
          </button>
          <button
            type="button"
            className="rounded-lg bg-white/10 px-3 py-1.5 text-sm disabled:opacity-40"
            disabled={step === 'import' || Boolean(confirmation) || exporting}
            onClick={previousStep}
          >
            Back
          </button>
          {step === 'review' ? (
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-lg bg-sky-400 px-3 py-1.5 text-sm text-slate-950 disabled:opacity-40"
              disabled={
                blockers.length > 0 ||
                sameVersionConflict ||
                exporting ||
                editor.loading ||
                editor.importing ||
                editor.saving ||
                Boolean(confirmation)
              }
              onClick={() => (verified ? downloadPackage() : void checkPackage())}
            >
              {verified ? (
                <Download size={16} aria-hidden />
              ) : (
                <PackageCheck size={16} aria-hidden />
              )}
              {exporting ? 'Checking…' : verified ? 'Download ZIP' : 'Check package'}
            </button>
          ) : (
            <button
              type="button"
              className="rounded-lg bg-sky-400 px-3 py-1.5 text-sm text-slate-950 disabled:opacity-40"
              disabled={
                !editor.draft.sources.length ||
                editor.loading ||
                editor.importing ||
                Boolean(confirmation) ||
                (step === 'slice' && changedGrid)
              }
              onClick={nextStep}
            >
              Next
            </button>
          )}
        </footer>
      </div>
      <input
        ref={inputRef}
        className="sr-only"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        aria-label="Choose source images"
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          void importFiles(Array.from(event.target.files ?? []))
          event.target.value = ''
        }}
      />
      <input
        ref={baselineInputRef}
        className="sr-only"
        type="file"
        accept="application/json,.json"
        aria-label="Choose previous appearance manifest"
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          void loadBaseline(event.target.files?.[0])
          event.target.value = ''
        }}
      />
    </dialog>
  )
}

export { CreatorWizard }
