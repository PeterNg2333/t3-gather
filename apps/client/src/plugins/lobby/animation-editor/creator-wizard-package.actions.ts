import { buildCreatorPackage } from './creator-package.helper.ts'
import {
  AppearanceManifestSchema,
  validateAppearanceManifest,
} from '@/shared/assets/appearance-package.dto.ts'

import { steps } from './creator-wizard.config.ts'
import type { WizardState } from './creator-wizard.state.ts'

const createNextStep = (state: WizardState) => {
  const { step, setStep } = state
  const nextStep = () => {
    const index = steps.findIndex((item) => item.id === step)
    if (index < steps.length - 1) setStep(steps[index + 1].id)
  }
  return nextStep
}

const createPreviousStep = (state: WizardState) => {
  const { step, setStep } = state
  const previousStep = () => {
    const index = steps.findIndex((item) => item.id === step)
    if (index > 0) setStep(steps[index - 1].id)
  }

  return previousStep
}

const createCheckPackage = (state: WizardState) => {
  const { editor, exportBusy, setPrepared, setExporting, blockers } = state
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

const createApplyPrivateAppearance = (state: WizardState) => {
  const { ctx, editor, personalBusy, setPersonalBusy, setPersonalStatus, verified } = state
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
