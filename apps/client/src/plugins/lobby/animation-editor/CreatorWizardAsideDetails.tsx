import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  RotateCcw,
  Scissors,
} from 'lucide-react'
import { CREATOR_FACINGS, resolvedClip } from './creator-draft.helper.ts'
import { suggestGrid } from './sprite-sheet.helper.ts'

import type { WizardModel } from './creator-wizard.controller.ts'

const facingIcons = { down: ArrowDown, up: ArrowUp, right: ArrowRight, left: ArrowLeft }
const iconButton =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-35'
const field =
  'w-full min-w-0 rounded-lg border border-white/10 bg-black/25 px-2 py-1 text-sm text-white'

const WizardAsideReview = ({ model }: { model: WizardModel }) => {
  const { editor, step } = model
  return (
    <>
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
                    resolvedClip(editor.draft.clips, requiredAction, direction)?.frames.length,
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
            Check generates lossless PNG assets and validates the actual encoded sizes. It keeps the
            draft and original images.
          </p>
        </section>
      )}
    </>
  )
}

const WizardAsideImport = ({ model }: { model: WizardModel }) => {
  const { editor, step, promptCopied, setPromptCopied, copyPrompt } = model
  return (
    <>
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
              Your notes stay in this local draft and are not included in the exported package.
            </p>
          </details>
        </section>
      )}
    </>
  )
}

const WizardAsideSlice = ({ model }: { model: WizardModel }) => {
  const {
    editor,
    step,
    setGridDraft,
    setConfirmation,
    source,
    draftGrid,
    setDraftGrid,
    changedGrid,
    validGrid,
    seek,
    requestGrid,
  } = model
  return (
    <>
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
                aria-label={source.originalFile ? 'Restore original image' : 'Auto process image'}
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
                onClick={() => setDraftGrid(suggestGrid(source.image.width, source.image.height))}
              >
                <RotateCcw size={16} aria-hidden />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['columns', 'rows', 'marginX', 'marginY', 'gapX', 'gapY'] as const).map((key) => (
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
            ))}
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
    </>
  )
}

export { WizardAsideReview, WizardAsideImport, WizardAsideSlice }
