import { SERVER_TIME, type SessionPort } from '@/kernel/sdk.ts'
import { buildCreatorPackage } from './creator-package.helper.ts'
import {
  AppearanceManifestSchema,
  validateAppearanceManifest,
} from '@/shared/assets/appearance-package.dto.ts'

import type { LiveDraft } from './creator-draft.hook.ts'
import type { WizardState } from './creator-wizard.state.ts'

const finishExport = (state: WizardState, controller: AbortController, personal = false) => {
  state.exportBusy.current = false
  if (state.exportProcessing.current === controller) state.exportProcessing.current = null
  if (controller.signal.aborted) return
  state.setExporting(false)
  if (personal) state.setPersonalBusy(false)
}

const createNextStep = (state: WizardState) => {
  const { step, setStep } = state
  const nextStep = () => {
    if (step === 'import') setStep('slice')
    else if (step === 'slice') setStep('assign')
    else setStep('review')
  }
  return nextStep
}

const createPreviousStep = (state: WizardState) => {
  const { step, setStep } = state
  const previousStep = () => {
    if (step === 'review' || step === 'scene') setStep('assign')
    else if (step === 'assign' || step === 'timeline') setStep('slice')
    else setStep('import')
  }

  return previousStep
}

const createCheckPackage = (state: WizardState) => {
  const { editor, exportBusy, exportProcessing, setPrepared, setExporting, blockers } = state
  const checkPackage = async () => {
    if (blockers.length || exportBusy.current || editor.importing || editor.saving) return
    exportBusy.current = true
    const controller = new AbortController()
    exportProcessing.current = controller
    setExporting(true)
    editor.setError('')
    try {
      const draft = editor.draft
      const result = await buildCreatorPackage(draft, controller.signal)
      if (controller.signal.aborted) return
      setPrepared({ draft, result })
    } catch (cause) {
      if (controller.signal.aborted) return
      setPrepared(null)
      editor.setError(cause instanceof Error ? cause.message : 'Could not prepare the package.')
    } finally {
      finishExport(state, controller)
    }
  }

  return checkPackage
}

const createDownloadPackage = (state: WizardState) => {
  const { verified, sameVersionConflict } = state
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

  return downloadPackage
}

const saveMovedHeight = async (session: SessionPort, draft: LiveDraft): Promise<void> => {
  if (draft.displayHeightTiles === undefined) return
  await session.data.update(
    { collection: 'members', id: session.me.uid },
    { appearanceHeightTiles: draft.displayHeightTiles, updatedAt: SERVER_TIME },
  )
}

const createApplyPrivateAppearance = (state: WizardState) => {
  const {
    ctx,
    editor,
    personalBusy,
    setPersonalBusy,
    setPersonalStatus,
    verified,
    exportBusy,
    exportProcessing,
    setExporting,
    setPrepared,
    blockers,
    setAppliedDraft,
  } = state
  const applyPrivateAppearance = async () => {
    const session = ctx.session.get()
    const service = session?.personalAppearance
    const editorBusy =
      editor.importing || editor.saving || editor.loading || Boolean(state.confirmation)
    const busy = personalBusy || exportBusy.current || editorBusy
    if (!session || !service || busy || blockers.length) return
    exportBusy.current = true
    const controller = new AbortController()
    exportProcessing.current = controller
    setExporting(true)
    setPersonalBusy(true)
    setPersonalStatus('')
    editor.setError('')
    try {
      const draft = editor.draft
      const result = verified ?? (await buildCreatorPackage(draft, controller.signal))
      if (controller.signal.aborted) return
      setPrepared({ draft, result })
      await service.publish(
        { ...result.manifest, versionId: `v-${crypto.randomUUID()}` },
        result.manifest.payloads.map((payload) => {
          const blob = result.payloadBlobs.get(payload.id)
          if (!blob) throw new Error(`${payload.id} is missing from the prepared package.`)
          return { id: payload.id, blob }
        }),
      )
      await saveMovedHeight(session, draft)
      await editor.save()
      if (controller.signal.aborted) return
      setAppliedDraft(draft)
      setPersonalStatus('Personal appearance applied.')
    } catch (cause) {
      if (controller.signal.aborted) return
      editor.setError(cause instanceof Error ? cause.message : 'Could not apply this appearance.')
    } finally {
      finishExport(state, controller, true)
    }
  }

  return applyPrivateAppearance
}

const createLoadBaseline = (state: WizardState) => {
  const { editor, setBaseline } = state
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

  return loadBaseline
}

const createCopyPrompt = (state: WizardState) => {
  const { editor, setPromptCopied } = state
  const copyPrompt = async () => {
    const prompt = [
      `Create a ${editor.draft.style} character sprite sheet for ${editor.draft.name || 'my character'}.`,
      'Keep the same character, scale, palette and foot position in every frame.',
      'Start with a standing view. Add walking, running, sitting or typing only when useful.',
      'Use one to four frames per action in a regular grid. Draw front, back or side views only where needed.',
      'A side view may be mirrored. Missing views reuse existing artwork, so sitting does not need four directions.',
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

  return copyPrompt
}

export {
  createNextStep,
  createPreviousStep,
  createCheckPackage,
  createDownloadPackage,
  createApplyPrivateAppearance,
  createLoadBaseline,
  createCopyPrompt,
}
