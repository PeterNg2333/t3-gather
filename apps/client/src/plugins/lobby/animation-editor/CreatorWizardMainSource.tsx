import { ImagePlus } from 'lucide-react'
import { appearanceHeight } from '@/shared/assets/appearance-size.helper.ts'
import { CreatorTimeline } from './CreatorTimeline.tsx'
import { CreatorScenePreview } from './CreatorScenePreview.tsx'
import { CreatorCutoutPreview } from './CreatorCutoutPreview.tsx'
import { FramePreview, SheetGrid } from './CreatorSheet.tsx'

import type { WizardModel } from './creator-wizard.controller.ts'

const iconButton =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-35'
const field =
  'w-full min-w-0 rounded-lg border border-white/10 bg-black/25 px-2 py-1 text-sm text-white'

const WizardMainSource = ({ model }: { model: WizardModel }) => {
  const { step, source } = model
  return (
    <>
      {source && step !== 'import' && step !== 'review' && (
        <div className="flex min-h-full flex-col items-center gap-3">
          <WizardSourceToolbar model={model} />
          <WizardSourceCanvas model={model} />
        </div>
      )}
    </>
  )
}

const WizardSourceToolbar = ({ model }: { model: WizardModel }) => {
  const {
    editor,
    inputRef,
    step,
    setSelectedSourceId,
    previewMode,
    setPreviewMode,
    selectEight,
    setSelectEight,
    eightStart,
    eightOrder,
    setEightOrder,
    setConfirmation,
    source,
    clip,
    mirrored,
    requestEight,
  } = model
  return (
    <>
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
        <details className="w-full rounded-lg border border-white/10 p-2 text-xs">
          <summary className="cursor-pointer">More animation options</summary>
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
        </details>
      )}
      {selectEight && step !== 'scene' && step !== 'slice' && (
        <div className="flex w-full flex-wrap items-end gap-2 rounded-lg border border-sky-400/30 bg-sky-400/5 p-2 text-xs">
          <label>
            Order
            <select
              className={field}
              value={eightOrder}
              onChange={(event) =>
                setEightOrder(event.target.value === 'base-first' ? 'base-first' : 'interleaved')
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
    </>
  )
}

const WizardSourceCanvas = ({ model }: { model: WizardModel }) => {
  const { editor, step, source, frames } = model
  return (
    <>
      <WizardCharacterPreview model={model} />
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
      <WizardSheetGrid model={model} />
      {(step === 'assign' || step === 'timeline') && !frames.length && (
        <p role="status" className="text-sm">
          Select an action and direction, then choose cells.
        </p>
      )}
      <WizardPlayback model={model} />
    </>
  )
}

const previewStatus = ({ clip, action, facing, mirrored }: WizardModel): string => {
  if (!clip) return 'Assign a Stand frame to preview your appearance.'
  if ('fallback' in clip && clip.fallback) return 'Reusing your assigned artwork for this view.'
  return `${action} · ${facing}${mirrored ? ' · mirrored' : ''}`
}

const WizardCharacterPreview = ({ model }: { model: WizardModel }) => {
  const {
    ctx,
    lobby,
    editor,
    step,
    facing,
    behindDesk,
    setBehindDesk,
    mirrored,
    activeFrame,
    currentFrame,
    frameSource,
  } = model
  return (
    <>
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
            heightTiles: appearanceHeight(
              editor.draft.displayHeightTiles ?? ctx.session.get()?.me.appearanceHeightTiles,
            ),
            behindObject: behindDesk,
          }}
          draft={editor.draft}
          onHeightTiles={editor.setDisplayHeightTiles}
          onBehindObject={setBehindDesk}
          status={previewStatus(model)}
        />
      )}
    </>
  )
}

const WizardSheetGrid = ({ model }: { model: WizardModel }) => {
  const {
    editor,
    step,
    selectEight,
    eightStart,
    source,
    draftGrid,
    displayFrames,
    mirrored,
    validGrid,
    addCell,
  } = model
  return (
    <>
      {step !== 'scene' && (
        <SheetGrid
          source={source.image}
          sourceId={source.id}
          grid={step === 'slice' && validGrid && draftGrid ? draftGrid : source.grid}
          frames={displayFrames}
          pixelated={editor.draft.style === 'pixel'}
          locked={mirrored || step === 'slice'}
          lockReason={
            mirrored ? 'Use own frames to edit this direction' : 'Open Actions to choose cells'
          }
          selectingEight={selectEight}
          eightStart={eightStart}
          onCell={addCell}
        />
      )}
    </>
  )
}

const WizardPlayback = ({ model }: { model: WizardModel }) => {
  const {
    step,
    playheadMs,
    playing,
    setPlaying,
    displayFrames,
    duration,
    activeFrame,
    sourceNames,
    seek,
  } = model
  return (
    <>
      {(step === 'assign' || step === 'timeline' || step === 'scene') && (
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
    </>
  )
}

export { WizardMainSource }
