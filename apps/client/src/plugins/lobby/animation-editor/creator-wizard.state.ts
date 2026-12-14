import { useEffect, useRef, useState, type RefObject } from 'react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { LobbyService } from '../lobby.service.ts'
import {
  playbackFrames,
  resolvedClip,
  sceneClip,
  type CreatorAction,
  type CreatorFacing,
} from './creator-draft.helper.ts'
import { useCreatorDraft } from './creator-draft.hook.ts'
import {
  compareCreatorVersion,
  exportProblems,
  type CreatorPackage,
} from './creator-package.helper.ts'
import type { LiveDraft } from './creator-draft.hook.ts'
import { type AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import {
  gridCell,
  timelineDuration,
  timelineFrameAt,
  timelineFrameStart,
  type GridSettings,
} from './sprite-sheet.helper.ts'

import { EMPTY_FRAMES, type Step, type Confirmation } from './creator-wizard.config.ts'
const useWizardDialogLifecycle = (
  dialogRef: RefObject<HTMLDialogElement | null>,
  openerRef: RefObject<HTMLElement | null>,
  dirty: boolean,
) => {
  useEffect(() => {
    openerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal()
    return () => openerRef.current?.focus()
  }, [dialogRef, openerRef])

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
}

const useWizardExportState = () => {
  const exportBusy = useRef(false)
  const exportProcessing = useRef<AbortController | null>(null)
  useEffect(() => () => exportProcessing.current?.abort(), [])
  return { exportBusy, exportProcessing }
}

const useWizardBaseState = ({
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
  const exportState = useWizardExportState()
  const openerRef = useRef<HTMLElement | null>(null)
  const [step, setStep] = useState<Step>('import')
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null)
  const [gridDraft, setGridDraft] = useState<{ sourceId: string; grid: GridSettings } | null>(null)
  const [action, setAction] = useState<CreatorAction>('idle')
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
  const [appliedDraft, setAppliedDraft] = useState<LiveDraft | null>(null)
  const [promptCopied, setPromptCopied] = useState(false)
  const [legacyBusy, setLegacyBusy] = useState(false)
  const [legacyStatus, setLegacyStatus] = useState('')
  const [baseline, setBaseline] = useState<AppearanceManifest | null>(null)
  useWizardDialogLifecycle(dialogRef, openerRef, editor.dirty)

  return {
    uid,
    ctx,
    lobby,
    onClose,
    editor,
    dialogRef,
    inputRef,
    baselineInputRef,
    ...exportState,
    step,
    setStep,
    selectedSourceId,
    setSelectedSourceId,
    gridDraft,
    setGridDraft,
    action,
    setAction,
    facing,
    setFacing,
    playheadMs,
    setPlayheadMs,
    playing,
    setPlaying,
    previewMode,
    setPreviewMode,
    selectEight,
    setSelectEight,
    eightStart,
    setEightStart,
    eightOrder,
    setEightOrder,
    behindDesk,
    setBehindDesk,
    confirmation,
    setConfirmation,
    prepared,
    setPrepared,
    exporting,
    setExporting,
    personalBusy,
    setPersonalBusy,
    personalStatus,
    setPersonalStatus,
    appliedDraft,
    setAppliedDraft,
    promptCopied,
    setPromptCopied,
    legacyBusy,
    setLegacyBusy,
    legacyStatus,
    setLegacyStatus,
    baseline,
    setBaseline,
  }
}

const wizardReview = ({
  editor,
  prepared,
  baseline,
  step,
}: ReturnType<typeof useWizardBaseState>) => {
  const verified = prepared?.draft === editor.draft ? prepared.result : null
  const blockers = step === 'review' ? exportProblems(editor.draft) : []
  const matchingBaseline = baseline?.packageId === editor.draft.packageId ? baseline : null
  const comparison =
    verified && matchingBaseline ? compareCreatorVersion(verified.manifest, matchingBaseline) : null
  const sameVersionConflict = comparison?.sameVersionConflict ?? false
  return { verified, blockers, matchingBaseline, comparison, sameVersionConflict }
}

const useWizardDerivedState = (base: ReturnType<typeof useWizardBaseState>) => {
  const {
    editor,
    selectedSourceId,
    gridDraft,
    action,
    facing,
    step,
    previewMode,
    playheadMs,
    playing,
    setPlayheadMs,
    setGridDraft,
  } = base
  const review = wizardReview(base)

  const source =
    editor.draft.sources.find((item) => item.id === selectedSourceId) ?? editor.draft.sources[0]
  const draftGrid =
    source && gridDraft?.sourceId === source.id ? gridDraft.grid : (source?.grid ?? null)
  const setDraftGrid = (grid: GridSettings | null) =>
    setGridDraft(source && grid ? { sourceId: source.id, grid } : null)

  const clip =
    step === 'scene' || step === 'review'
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
  }, [activeFrame, displayFrames, duration, playheadMs, playing, setPlayheadMs])

  return {
    source,
    draftGrid,
    setDraftGrid,
    clip,
    frames,
    displayFrames,
    mirrored,
    duration,
    activeFrame,
    currentFrame,
    frameSource,
    sourceNames,
    changedGrid,
    validGrid,
    ...review,
  }
}

export { useWizardBaseState, useWizardDerivedState }
export type WizardState = ReturnType<typeof useWizardBaseState> &
  ReturnType<typeof useWizardDerivedState>
