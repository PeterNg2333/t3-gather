import { useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, FlipHorizontal2, Trash2 } from 'lucide-react'
import { CREATOR_ACTIONS, CREATOR_FACINGS, resolvedClip } from './creator-draft.helper.ts'
import { actionLabels, directionLabels } from './creator-direction.helper.ts'
import {
  applyFrameDuration,
  changeDurationDraft,
  commitDurationDraft,
} from './duration-input.helper.ts'

import type { WizardModel } from './creator-wizard.controller.ts'

const facingIcons = { down: ArrowDown, up: ArrowUp, right: ArrowRight, left: ArrowLeft }
const iconButton =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-35'
const field =
  'w-full min-w-0 rounded-lg border border-white/10 bg-black/25 px-2 py-1 text-sm text-white'

const asideActionStatus = ({
  step,
  action,
  facing,
  clip,
  frames,
  displayFrames,
  mirrored,
}: WizardModel): string => {
  if (step === 'scene' && clip && 'fallback' in clip && clip.fallback) {
    return 'Reusing your assigned artwork for this view.'
  }
  if (!frames.length) return 'Optional view. Add frames here or reuse your assigned artwork.'
  const unit = displayFrames.length === 1 ? 'frame' : 'frames'
  const suffix = mirrored ? ' · mirrored' : ''
  return `${actionLabels[action]} · ${directionLabels[facing]} · ${displayFrames.length} ${unit}${suffix}`
}

const WizardAsideAction = ({ model }: { model: WizardModel }) => {
  const { step } = model
  return (
    <>
      {(step === 'assign' || step === 'timeline' || step === 'scene') && (
        <section className="space-y-3" aria-label="Action and direction">
          <WizardDirectionControls model={model} />
          <p role="status" className="text-xs">
            {asideActionStatus(model)}
          </p>
          <WizardMirrorControls model={model} />
          <WizardFrameControls model={model} />
        </section>
      )}
    </>
  )
}

const DurationInput = ({
  label,
  value,
  min,
  max,
  onCommit,
}: {
  label: string
  value: number
  min: number
  max: number
  onCommit(next: number): void
}) => {
  const [draft, setDraft] = useState<string | null>(null)
  const commitDraft = (currentDraft: string | null) => {
    const committed = commitDurationDraft(currentDraft, value, min, max)
    if (committed !== null) onCommit(committed)
    setDraft(null)
  }
  return (
    <label className="block">
      {label}
      <input
        className={field}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={draft ?? String(value)}
        onChange={(event) => {
          const next = changeDurationDraft(event.target.value, min, max)
          setDraft(next.draft)
          if (next.commit !== null && next.commit !== value) onCommit(next.commit)
        }}
        onBlur={() => commitDraft(draft)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            commitDraft(draft)
            return
          }
          if (event.key === 'Escape' && draft !== null) {
            event.stopPropagation()
            setDraft(null)
          }
        }}
      />
    </label>
  )
}

const WizardFrameControls = ({ model }: { model: WizardModel }) => {
  const { step, action, facing, clip, frames, mirrored, currentFrame, sourceNames, changeFrames } =
    model
  if ((step !== 'assign' && step !== 'timeline') || !currentFrame || mirrored) return null
  const isExtra = currentFrame.layer === 'extra'
  const baseDuration = frames[currentFrame.baseIndex].durationMs
  const durationValue = isExtra
    ? (clip?.extra?.[currentFrame.baseIndex]?.splitAtMs ?? 1)
    : baseDuration
  const maxDuration = isExtra ? Math.max(1, baseDuration - 1) : 1000
  return (
    <div className="space-y-2 border-t border-white/10 pt-2 text-xs">
      <p className="break-all">
        {sourceNames[currentFrame.sourceId]} · cell {currentFrame.cellIndex + 1}
      </p>
      <DurationInput
        key={`${action}:${facing}:${currentFrame.layer}:${currentFrame.baseIndex}:${frames.length}`}
        label={isExtra ? 'Split after (ms)' : 'Base duration (ms)'}
        value={durationValue}
        min={isExtra ? 1 : 50}
        max={maxDuration}
        onCommit={(nextValue) => {
          const updated = applyFrameDuration(
            frames,
            clip?.extra,
            currentFrame.baseIndex,
            currentFrame.layer,
            nextValue,
          )
          if (updated)
            changeFrames(updated.frames, currentFrame.baseIndex, updated.extra, currentFrame.layer)
        }}
      />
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
          aria-label={currentFrame.layer === 'extra' ? 'Remove extra frame layer' : 'Remove frame'}
          title={currentFrame.layer === 'extra' ? 'Remove extra frame layer' : 'Remove frame'}
          onClick={() => {
            if (currentFrame.layer === 'extra') changeFrames([...frames], currentFrame.baseIndex)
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
