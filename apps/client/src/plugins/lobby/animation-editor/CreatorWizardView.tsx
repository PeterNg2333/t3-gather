import { type ChangeEvent } from 'react'
import { X } from 'lucide-react'

import { steps, primaryStep } from './creator-wizard.config.ts'
import type { WizardModel } from './creator-wizard.controller.ts'
import { WizardMainReview } from './CreatorWizardMainReview.tsx'
import { WizardMainImport } from './CreatorWizardMainImport.tsx'
import { WizardMainSource } from './CreatorWizardMainSource.tsx'
import {
  WizardAsideReview,
  WizardAsideDraft,
  WizardAsideSlice,
} from './CreatorWizardAsideDetails.tsx'
import { WizardAsideAction } from './CreatorWizardAsideActions.tsx'
import { WizardStatus, WizardFooter } from './CreatorWizardFooter.tsx'

const iconButton =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-35'
const wizardDialogClass =
  'bottom-[var(--gather-safe-bottom)] m-auto h-[min(700px,calc(var(--gather-page-height)-1rem))] max-h-none w-[min(1100px,calc(100vw-1rem))] max-w-none overflow-hidden rounded-2xl border border-white/15 bg-(--surface) p-0 text-(--text) shadow-2xl backdrop:bg-slate-950/75'
const CreatorWizardView = ({ model }: { model: WizardModel }) => {
  const {
    onClose,
    editor,
    dialogRef,
    inputRef,
    baselineInputRef,
    step,
    setStep,
    confirmation,
    exporting,
    personalBusy,
    setPromptCopied,
    legacyStatus,
    changedGrid,
    importFiles,
    requestClose,
    loadBaseline,
  } = model
  const activeStep = primaryStep[step]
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
      className={wizardDialogClass}
    >
      <div className="flex h-full min-h-0 flex-col">
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
          <h2 className="mr-2 text-sm font-semibold">Appearance</h2>
          <input
            aria-label="Name"
            placeholder="Name your appearance"
            maxLength={80}
            className="mr-2 min-w-0 flex-1 rounded-lg border border-white/15 bg-black/25 px-2 py-1 text-sm"
            value={editor.draft.name}
            disabled={editor.loading || exporting || personalBusy}
            onChange={(event) => {
              editor.setName(event.target.value)
              setPromptCopied(false)
            }}
          />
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
          className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[max-content_max-content_max-content] overflow-y-auto md:grid-cols-[144px_minmax(0,1fr)_230px] md:grid-rows-1 md:overflow-hidden"
        >
          <nav
            aria-label="Creator steps"
            className="flex gap-1 border-b border-white/10 p-2 md:flex-col md:border-r md:border-b-0"
          >
            {steps.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={`flex min-h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg border px-2 py-2 text-xs md:flex-none md:justify-start ${activeStep === id ? 'border-sky-400/60 bg-sky-400/20 text-sky-200' : 'border-white/10 bg-white/5 hover:bg-white/15'}`}
                disabled={
                  (!editor.draft.sources.length && id !== 'import') ||
                  (changedGrid &&
                    (id === 'assign' || id === 'timeline' || id === 'scene' || id === 'review'))
                }
                aria-label={label}
                title={label}
                aria-current={activeStep === id ? 'step' : undefined}
                onClick={() => setStep(id)}
              >
                <Icon size={18} aria-hidden />
                <span>{label}</span>
              </button>
            ))}
          </nav>
          <main className="min-h-0 p-3 sm:p-4 md:overflow-y-auto">
            {legacyStatus && (
              <p role="status" className="mb-3 text-xs">
                {legacyStatus}
              </p>
            )}
            <WizardMainReview model={model} />
            <WizardMainImport model={model} />
            <WizardMainSource model={model} />
          </main>
          <aside
            aria-label="Creator settings"
            className="min-h-0 space-y-3 border-t border-white/10 p-3 md:overflow-y-auto md:border-t-0 md:border-l"
          >
            <WizardAsideDraft model={model} />
            <WizardAsideReview model={model} />
            <WizardAsideSlice model={model} />
            <WizardAsideAction model={model} />
          </aside>
        </div>
        <WizardStatus model={model} />
        <WizardFooter model={model} />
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

export { CreatorWizardView }
