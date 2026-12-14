import { Download, PackageCheck, Save, UserRoundCheck } from 'lucide-react'

import type { WizardModel } from './creator-wizard.controller.ts'

const confirmationMessage = (confirmation: NonNullable<WizardModel['confirmation']>): string => {
  switch (confirmation.kind) {
    case 'grid':
      return `Re-slicing clears these assignments: ${confirmation.affected.join(', ')}.`
    case 'source':
      return `Remove source? Affected: ${confirmation.affected.length ? confirmation.affected.join(', ') : 'none'}.`
    case 'mirror':
      return `Replace ${confirmation.action} · ${confirmation.facing} with a mirror?`
    case 'eight':
      return `Replace ${confirmation.action} · ${confirmation.facing} with eight cells from this source? Existing frames will be replaced.`
    case 'resume':
      return 'Discard unsaved changes and restore the saved draft?'
    case 'delete':
      return 'Delete the saved draft on this device?'
    case 'close':
      return 'Unsaved changes will be lost. Saved draft stays on this device.'
  }
}

const WizardStatus = ({ model }: { model: WizardModel }) => {
  const {
    editor,
    dialogRef,
    confirmation,
    setConfirmation,
    source,
    setDraftGrid,
    confirmChange,
    verified,
  } = model
  return (
    <>
      {(editor.error || editor.status || verified?.warnings.length || confirmation) && (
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
          {verified?.warnings.map((warning) => (
            <p key={warning} role="status" className="text-amber-200">
              Warning: {warning}
            </p>
          ))}
          {confirmation && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex-1">{confirmationMessage(confirmation)}</span>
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
    </>
  )
}

const WizardFooter = ({ model }: { model: WizardModel }) => {
  const { editor, step, confirmation, exporting, personalStatus, appliedDraft, previousStep } =
    model
  return (
    <>
      <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-white/10 px-3 py-2">
        {personalStatus && appliedDraft === editor.draft && (
          <output role="status" className="mr-auto text-xs text-emerald-300">
            {personalStatus}
          </output>
        )}
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-2 py-2 text-xs disabled:opacity-40"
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
          Save draft
        </button>
        <button
          type="button"
          className="rounded-lg bg-white/10 px-3 py-1.5 text-sm disabled:opacity-40"
          disabled={step === 'import' || Boolean(confirmation) || exporting}
          onClick={previousStep}
        >
          Back
        </button>
        {step !== 'review' && <WizardNextAction model={model} />}
        <WizardApplyAction model={model} />
      </footer>
    </>
  )
}

const WizardApplyAction = ({ model }: { model: WizardModel }) => {
  const {
    ctx,
    editor,
    step,
    personalBusy,
    exporting,
    blockers,
    appliedDraft,
    applyPrivateAppearance,
  } = model
  if (step !== 'review' || !ctx.session.get()?.personalAppearance) return null
  const applied = appliedDraft === editor.draft
  const editorBusy =
    editor.saving || editor.importing || editor.loading || Boolean(model.confirmation)
  return (
    <button
      type="button"
      className="inline-flex items-center gap-2 rounded-lg bg-sky-400 px-3 py-2 text-sm font-medium text-slate-950 disabled:opacity-40"
      aria-label="Use as my personal appearance"
      title="Use as my personal appearance"
      disabled={personalBusy || exporting || blockers.length > 0 || applied || editorBusy}
      onClick={() => void applyPrivateAppearance()}
    >
      <UserRoundCheck size={17} aria-hidden />
      {personalBusy ? 'Applying…' : applied ? 'In use' : 'Use appearance'}
    </button>
  )
}

const WizardReviewAction = ({ model }: { model: WizardModel }) => {
  const {
    editor,
    confirmation,
    exporting,
    blockers,
    sameVersionConflict,
    verified,
    checkPackage,
    downloadPackage,
  } = model
  const blocked = blockers.length > 0 || sameVersionConflict || exporting
  const busy = editor.loading || editor.importing || editor.saving || Boolean(confirmation)
  return (
    <button
      type="button"
      className="inline-flex items-center gap-2 rounded-lg bg-sky-400 px-3 py-1.5 text-sm text-slate-950 disabled:opacity-40"
      disabled={blocked || busy}
      onClick={() => (verified ? downloadPackage() : void checkPackage())}
    >
      {verified ? <Download size={16} aria-hidden /> : <PackageCheck size={16} aria-hidden />}
      {exporting ? 'Checking…' : verified ? 'Download ZIP' : 'Check package'}
    </button>
  )
}

const WizardNextAction = ({ model }: { model: WizardModel }) => {
  const { editor, step, confirmation, changedGrid, nextStep } = model
  const busy = editor.loading || editor.importing || Boolean(confirmation)
  const blocked = !editor.draft.sources.length || (step === 'slice' && changedGrid)
  return (
    <button
      type="button"
      className="rounded-lg bg-sky-400 px-3 py-1.5 text-sm text-slate-950 disabled:opacity-40"
      disabled={blocked || busy}
      onClick={nextStep}
    >
      Next
    </button>
  )
}

export { WizardStatus, WizardFooter, WizardReviewAction }
