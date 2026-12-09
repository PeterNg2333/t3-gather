import { type DragEvent } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { affectedClips } from './creator-draft.helper.ts'

import type { WizardModel } from './creator-wizard.controller.ts'

const iconButton =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-35'

const WizardMainImport = ({ model }: { model: WizardModel }) => {
  const {
    ctx,
    editor,
    inputRef,
    step,
    setStep,
    setSelectedSourceId,
    setConfirmation,
    legacyBusy,
    source,
    importFiles,
    importCurrentImage,
    restore,
  } = model
  return (
    <>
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
            <span>{editor.importing ? 'Processing images…' : 'Drop images or choose files'}</span>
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
    </>
  )
}

export { WizardMainImport }
