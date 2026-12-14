import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

import type { WizardModel } from './creator-wizard.controller.ts'
import { FramePreview } from './CreatorSheet.tsx'
import { WizardReviewAction } from './CreatorWizardFooter.tsx'

const iconButton =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-35'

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

const WizardMainReview = ({ model }: { model: WizardModel }) => {
  const { editor, step, verified, blockers } = model
  return (
    <>
      {step === 'review' && (
        <section className="space-y-4" aria-label="Package review">
          <FramePreview
            source={model.frameSource?.image ?? null}
            grid={model.frameSource?.grid ?? null}
            frame={model.currentFrame}
            frameNumber={model.activeFrame + 1}
            mirrored={model.mirrored}
            pixelated={editor.draft.style === 'pixel'}
          />
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button
              type="button"
              className="rounded-lg bg-white/10 px-3 py-2"
              onClick={() => model.setStep('scene')}
            >
              Preview in office
            </button>
            <p className="text-xs opacity-75">
              Use appearance checks and applies your draft. Missing views reuse your artwork.
            </p>
          </div>
          <p role="note" className="text-xs text-amber-200">
            Up to two saved appearance versions are kept. Saving a third replaces the oldest.
          </p>
          {verified && (
            <p className="text-xs text-slate-300" aria-label="Export frame size">
              Export frames: {verified.manifest.canvasSize.w} × {verified.manifest.canvasSize.h} px.
              Original source images are kept in the draft and ZIP.
            </p>
          )}
          {blockers.length > 0 && (
            <div className="space-y-1 rounded-lg border border-rose-400/30 bg-rose-400/5 p-3">
              <h4 className="text-sm font-medium text-rose-200">Fix before use</h4>
              <ul className="list-disc space-y-1 pl-5 text-xs text-rose-200">
                {blockers.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            </div>
          )}
          <details className="space-y-3 rounded-lg border border-white/10 p-3 text-xs">
            <summary className="cursor-pointer">Export ZIP / official Gallery</summary>
            {verified && (
              <PackageThumbnail
                blob={verified.thumbnail}
                pixelated={editor.draft.style === 'pixel'}
              />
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
            <WizardVersionComparison model={model} />
            <WizardReviewAction model={model} />
            <p className="text-xs">
              Personal appearances are applied directly. Download a ZIP to submit an official
              Gallery appearance through a PR.
            </p>
          </details>
        </section>
      )}
    </>
  )
}

const WizardVersionComparison = ({ model }: { model: WizardModel }) => {
  const {
    editor,
    baselineInputRef,
    baseline,
    setBaseline,
    matchingBaseline,
    comparison,
    sameVersionConflict,
  } = model
  return (
    <>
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
            No previous version selected. Compare against the published package during PR review.
          </p>
        )}
        {sameVersionConflict && (
          <p role="alert" className="text-rose-300">
            This version ID already exists with different content. Enter a new version before
            export.
          </p>
        )}
      </div>
    </>
  )
}

export { WizardMainReview }
