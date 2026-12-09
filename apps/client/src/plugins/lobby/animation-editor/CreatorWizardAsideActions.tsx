import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, FlipHorizontal2, Trash2 } from 'lucide-react'
import { CREATOR_ACTIONS, CREATOR_FACINGS, resolvedClip } from './creator-draft.helper.ts'
import { actionLabels, directionLabels } from './creator-direction.helper.ts'

import type { WizardModel } from './creator-wizard.controller.ts'

const facingIcons = { down: ArrowDown, up: ArrowUp, right: ArrowRight, left: ArrowLeft }
const iconButton =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-35'
const field =
  'w-full min-w-0 rounded-lg border border-white/10 bg-black/25 px-2 py-1 text-sm text-white'

const WizardAsideAction = ({ model }: { model: WizardModel }) => {
  const { step, action, facing, clip, frames, displayFrames, mirrored } = model
  return (
    <>
      {(step === 'assign' || step === 'timeline' || step === 'scene') && (
        <section className="space-y-3" aria-label="Action and direction">
          <WizardDirectionControls model={model} />
          <p role="status" className="text-xs">
            {step === 'scene' && clip && 'fallback' in clip && clip.fallback
              ? 'Reusing your assigned artwork for this view.'
              : frames.length
                ? `${actionLabels[action]} · ${directionLabels[facing]} · ${displayFrames.length} frame${displayFrames.length === 1 ? '' : 's'}${mirrored ? ' · mirrored' : ''}`
                : 'Optional view. Add frames here or reuse your assigned artwork.'}
          </p>
          <WizardMirrorControls model={model} />
          <WizardFrameControls model={model} />
        </section>
      )}
    </>
  )
}

const WizardFrameControls = ({ model }: { model: WizardModel }) => {
  const { step, clip, frames, mirrored, currentFrame, sourceNames, changeFrames } = model
  return (
    <>
      {(step === 'assign' || step === 'timeline') && currentFrame && !mirrored && (
        <div className="space-y-2 border-t border-white/10 pt-2 text-xs">
          <p className="break-all">
            {sourceNames[currentFrame.sourceId]} · cell {currentFrame.cellIndex + 1}
          </p>
          <label className="block">
            {currentFrame.layer === 'extra' ? 'Split after (ms)' : 'Base duration (ms)'}
            <input
              className={field}
              type="number"
              min={currentFrame.layer === 'extra' ? 1 : 50}
              max={1000}
              value={
                currentFrame.layer === 'extra'
                  ? (clip?.extra?.[currentFrame.baseIndex]?.splitAtMs ?? 1)
                  : frames[currentFrame.baseIndex].durationMs
              }
              onChange={(event) => {
                const value = event.target.valueAsNumber
                if (!Number.isInteger(value)) return
                if (currentFrame.layer === 'extra') {
                  if (
                    !clip?.extra ||
                    value < 1 ||
                    value >= frames[currentFrame.baseIndex].durationMs
                  )
                    return
                  const extra = [...clip.extra]
                  extra[currentFrame.baseIndex] = {
                    ...extra[currentFrame.baseIndex],
                    splitAtMs: value,
                  }
                  changeFrames([...frames], currentFrame.baseIndex, extra)
                  return
                }
                if (value < 50 || value > 1000) return
                const next = [...frames]
                next[currentFrame.baseIndex] = {
                  ...next[currentFrame.baseIndex],
                  durationMs: value,
                }
                const extra = clip?.extra?.map((item, index) =>
                  index === currentFrame.baseIndex && item.splitAtMs >= value
                    ? { ...item, splitAtMs: Math.max(1, Math.floor(value / 2)) }
                    : item,
                )
                changeFrames(next, currentFrame.baseIndex, extra)
              }}
            />
          </label>
          <div className="flex gap-1">
            <button
              type="button"
              className={iconButton}
              disabled={currentFrame.baseIndex === 0}
              aria-label="Move frame left"
              title="Move frame left"
              onClick={() => {
                const next = [...frames]
                const index = currentFrame.baseIndex
                ;[next[index - 1], next[index]] = [next[index], next[index - 1]]
                const extra = clip?.extra ? [...clip.extra] : undefined
                if (extra) [extra[index - 1], extra[index]] = [extra[index], extra[index - 1]]
                changeFrames(next, index - 1, extra)
              }}
            >
              <ArrowLeft size={16} aria-hidden />
            </button>
            <button
              type="button"
              className={iconButton}
              disabled={currentFrame.baseIndex === frames.length - 1}
              aria-label="Move frame right"
              title="Move frame right"
              onClick={() => {
                const next = [...frames]
                const index = currentFrame.baseIndex
                ;[next[index], next[index + 1]] = [next[index + 1], next[index]]
                const extra = clip?.extra ? [...clip.extra] : undefined
                if (extra) [extra[index], extra[index + 1]] = [extra[index + 1], extra[index]]
                changeFrames(next, index + 1, extra)
              }}
            >
              <ArrowRight size={16} aria-hidden />
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label={
                currentFrame.layer === 'extra' ? 'Remove extra frame layer' : 'Remove frame'
              }
              title={currentFrame.layer === 'extra' ? 'Remove extra frame layer' : 'Remove frame'}
              onClick={() => {
                if (currentFrame.layer === 'extra')
                  changeFrames([...frames], currentFrame.baseIndex)
                else
                  changeFrames(
                    frames.filter((_, index) => index !== currentFrame.baseIndex),
                    currentFrame.baseIndex,
                  )
              }}
            >
              <Trash2 size={16} aria-hidden />
            </button>
          </div>
        </div>
      )}
    </>
  )
}

const WizardDirectionControls = ({ model }: { model: WizardModel }) => {
  const { editor, action, facing, selectClip } = model
  return (
    <>
      <label className="block text-xs">
        Action
        <select
          className={field}
          value={action}
          onChange={(event) => selectClip(event.target.value as typeof action, facing)}
        >
          {CREATOR_ACTIONS.map((item) => (
            <option key={item} value={item}>
              {actionLabels[item]}
              {item === 'idle' ? ' (required)' : ' (optional)'}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-1" role="group" aria-label="Direction">
        {CREATOR_FACINGS.map((item) => {
          const Icon = facingIcons[item]
          const complete = Boolean(resolvedClip(editor.draft.clips, action, item)?.frames.length)
          return (
            <button
              key={item}
              type="button"
              className={`relative inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border px-2 py-1 text-xs ${facing === item ? 'border-sky-400/60 bg-sky-400/20 text-sky-200' : 'border-white/10 bg-white/5'}`}
              aria-label={`${item} direction${complete ? ', assigned' : ', missing'}`}
              title={`${directionLabels[item]} · ${complete ? 'own frames' : 'uses existing artwork until assigned'}`}
              aria-pressed={facing === item}
              onClick={() => selectClip(action, item)}
            >
              <Icon size={17} aria-hidden />
              {directionLabels[item]}
              <span
                className={`absolute right-1 bottom-1 size-1.5 rounded-full ${complete ? 'bg-emerald-400' : 'bg-white/30'}`}
              />
            </button>
          )
        })}
      </div>
    </>
  )
}

const WizardMirrorControls = ({ model }: { model: WizardModel }) => {
  const { facing, mirrored, toggleMirror } = model
  return (
    <>
      {(facing === 'left' || facing === 'right') && (
        <button
          type="button"
          className="flex items-center gap-2 rounded-lg bg-white/10 px-2 py-1.5 text-xs"
          aria-label={
            mirrored ? 'Remove mirror' : `Mirror ${facing === 'left' ? 'right' : 'left'} frames`
          }
          title={
            mirrored ? 'Remove mirror' : `Mirror ${facing === 'left' ? 'right' : 'left'} frames`
          }
          onClick={toggleMirror}
        >
          <FlipHorizontal2 size={16} aria-hidden />
          {mirrored ? 'Use own frames' : `Mirror ${facing === 'left' ? 'right' : 'left'}`}
        </button>
      )}
      {mirrored && <p className="text-xs">Choose “Use own frames” to edit this direction.</p>}
    </>
  )
}

export { WizardAsideAction, WizardDirectionControls }
