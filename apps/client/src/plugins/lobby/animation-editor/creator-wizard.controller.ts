import type { KernelContext } from '@/kernel/sdk.ts'
import type { LobbyService } from '../lobby.service.ts'
import { useWizardBaseState, useWizardDerivedState } from './creator-wizard.state.ts'
import {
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
} from './creator-wizard-source.actions.ts'
import {
  createNextStep,
  createPreviousStep,
  createCheckPackage,
  createDownloadPackage,
  createApplyPrivateAppearance,
  createLoadBaseline,
  createCopyPrompt,
} from './creator-wizard-package.actions.ts'

const useCreatorWizardController = (args: {
  uid: string
  ctx: KernelContext
  lobby: LobbyService
  onClose(): void
}) => {
  const base = useWizardBaseState(args)
  const derived = useWizardDerivedState(base)
  const ctx = { ...base, ...derived }
  const seek = createSeek(ctx)
  const selectClip = createSelectClip(ctx)
  const importFiles = createImportFiles(ctx)
  const importCurrentImage = createImportCurrentImage(ctx)
  const applyGrid = createApplyGrid(ctx)
  const requestGrid = createRequestGrid(ctx, applyGrid)
  const addCell = createAddCell(ctx, seek)
  const changeFrames = createChangeFrames(ctx, seek)
  const applyEight = createApplyEight(ctx, seek)
  const requestEight = createRequestEight(ctx, applyEight)
  const toggleMirror = createToggleMirror(ctx, seek)
  const requestClose = createRequestClose(ctx)
  const restore = createRestore(ctx, selectClip)
  const confirmChange = createConfirmChange(ctx, applyGrid, seek, applyEight, restore)
  const nextStep = createNextStep(ctx)
  const previousStep = createPreviousStep(ctx)
  const checkPackage = createCheckPackage(ctx)
  const downloadPackage = createDownloadPackage(ctx)
  const applyPrivateAppearance = createApplyPrivateAppearance(ctx)
  const loadBaseline = createLoadBaseline(ctx)
  const copyPrompt = createCopyPrompt(ctx)
  return {
    ...ctx,
    seek,
    selectClip,
    importFiles,
    importCurrentImage,
    applyGrid,
    requestGrid,
    addCell,
    changeFrames,
    applyEight,
    requestEight,
    toggleMirror,
    requestClose,
    restore,
    confirmChange,
    nextStep,
    previousStep,
    checkPackage,
    downloadPackage,
    applyPrivateAppearance,
    loadBaseline,
    copyPrompt,
  }
}

export { useCreatorWizardController }
export type WizardState = ReturnType<typeof useWizardBaseState> &
  ReturnType<typeof useWizardDerivedState>
export type WizardModel = ReturnType<typeof useCreatorWizardController>
