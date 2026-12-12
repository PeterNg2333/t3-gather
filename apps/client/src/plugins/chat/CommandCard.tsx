import { Link2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { formatCountdown } from '@/shared/helpers/index.ts'
import type { LinkReason } from '@/shared/types.ts'
import type { ComposerModel } from './composer.hook.ts'
import { commandHints } from './command.helper.ts'
import { CHAT_CONFIG } from './constants.ts'

const REASONS: Record<LinkReason, string> = {
  off: 'Link to T3 is not connected on this computer.',
  approval: 'The helper is running. Waiting for your approval in T3.',
  unavailable: 'The local helper or T3 is not reachable.',
  ok: 'Link to T3 is connected.',
}

const STEPS = [
  'Start the helper: pnpm t3-link',
  'Open Link to T3 from the dock and press Connect.',
  'Approve Read only access in T3, then come back here.',
]

const COPY = {
  empty: 'Add a short description after the command, for example: /ai fireworks over the cafe.',
  'too-long': `Keep the description to ${CHAT_CONFIG.commandPromptMax} characters or fewer.`,
} as const

const SAVE_COPY = {
  prompt: 'Save this effect to replay it later? Pick a slot. Close this card to skip.',
  empty: (key: string) => `Save to ${key}`,
  replace: (key: string, name: string) => `Replace ${key} · ${name}`,
} as const

const CooldownLine = ({
  composer,
  kind,
}: {
  composer: ComposerModel
  kind: 'effect' | 'skill'
}) => {
  const cooldown = composer.cooldown[kind]
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!cooldown) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [cooldown])
  if (!cooldown || cooldown.until <= now) return null
  const label = kind === 'skill' ? 'Next skill' : 'Next effect'
  return (
    <p className="gather-conversation-hint mt-1 text-xs opacity-80">
      {cooldown.reason === 'daily'
        ? 'Daily effect limit reached. Resets 00:00 UTC.'
        : `${label} in ${formatCountdown(cooldown.until - now)}`}
    </p>
  )
}

const RARITY_LABEL = {
  common: 'Common',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
} as const

const PreviewDetails = ({ preview }: { preview: NonNullable<ComposerModel['run']>['preview'] }) => {
  if (!preview) return null
  return (
    <>
      <p className="gather-conversation-hint">{preview.flavor}</p>
      <p className="gather-conversation-hint text-xs opacity-80">{preview.summary}</p>
      {preview.adjusted && (
        <p className="gather-conversation-hint text-xs opacity-80">
          Toned down to fit the Arena power limit.
        </p>
      )}
      <p className="gather-conversation-hint text-xs opacity-80">
        Saving starts a 10 minute cooldown. Reroll and Discard do not.
      </p>
    </>
  )
}

const SaveSlotChoice = ({ composer }: { composer: ComposerModel }) => {
  const slots = composer.run?.saveSlots
  if (composer.run?.phase !== 'done' || !slots) return null
  return (
    <div role="group" aria-label="Save this effect" className="mt-3">
      <p className="gather-conversation-hint text-xs opacity-80">{SAVE_COPY.prompt}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {slots.map((name, index) => {
          const key = String(CHAT_CONFIG.firstEffectSlotKey + index)
          return (
            <button
              key={key}
              type="button"
              onClick={() => composer.saveEffect(index)}
              className="max-w-full truncate rounded-xl bg-white/10 px-3 py-2 text-sm"
            >
              {name ? SAVE_COPY.replace(key, name) : SAVE_COPY.empty(key)}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const RunActions = ({
  composer,
  phase,
}: {
  composer: ComposerModel
  phase: NonNullable<ComposerModel['run']>['phase']
}) => {
  const { fxActive, cancelFx, retryFx, decide, openLinkPanel } = composer
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {phase === 'preview' && (
        <>
          <button
            type="button"
            onClick={() => decide('save')}
            className="rounded-xl bg-(--accent) px-3 py-2 text-sm font-medium text-slate-950"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => decide('reroll')}
            className="rounded-xl bg-white/10 px-3 py-2 text-sm"
          >
            Reroll
          </button>
          <button
            type="button"
            onClick={() => decide('discard')}
            className="rounded-xl bg-white/10 px-3 py-2 text-sm"
          >
            Discard
          </button>
        </>
      )}
      {fxActive && phase !== 'saving' && (
        <button
          type="button"
          onClick={cancelFx}
          className="rounded-xl bg-white/10 px-3 py-2 text-sm"
        >
          Cancel
        </button>
      )}
      {phase === 'error' && (
        <>
          <button
            type="button"
            onClick={retryFx}
            className="rounded-xl bg-(--accent) px-3 py-2 text-sm font-medium text-slate-950"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={openLinkPanel}
            className="rounded-xl bg-white/10 px-3 py-2 text-sm"
          >
            Open Link to T3
          </button>
        </>
      )}
    </div>
  )
}

const RunCard = ({ composer }: { composer: ComposerModel }) => {
  const { run, fxActive, dismissRun } = composer
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!fxActive) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [fxActive])
  if (!run) return null
  const seconds = Math.max(0, Math.floor((now - run.startedAt) / 1000))
  const copy = {
    generating: `Your T3 Code is designing your ${run.kind === 'skill' ? 'skill' : 'effect'}… ${seconds} s`,
    preview: run.preview ? `${run.preview.name} · ${RARITY_LABEL[run.preview.rarity]}` : 'Preview',
    saving: 'Saving your skill…',
    retrying: `Fixing the reply (try 2 of 2)… ${seconds} s`,
    done: run.message ?? 'Done.',
    error: run.message ?? 'Something went wrong.',
  }[run.phase]
  return (
    <aside
      aria-label="Command status"
      role="status"
      aria-live="polite"
      className="gather-conversation-preview"
    >
      <header className="gather-conversation-heading">
        <strong>{run.kind === 'skill' ? '/skill' : '/ai'}</strong>
        <button
          type="button"
          aria-label="Dismiss"
          disabled={fxActive || run.phase === 'preview'}
          onClick={dismissRun}
        >
          <X size={20} aria-hidden />
        </button>
      </header>
      <p className="gather-conversation-hint">{copy}</p>
      <PreviewDetails preview={run.preview} />
      <SaveSlotChoice composer={composer} />
      {!fxActive && run.phase !== 'preview' && <CooldownLine composer={composer} kind={run.kind} />}
      {fxActive && run.phase !== 'saving' && (
        <p className="gather-conversation-hint mt-1 text-xs opacity-70">
          Cancelling does not stop a T3 run that already started.
        </p>
      )}
      <RunActions composer={composer} phase={run.phase} />
    </aside>
  )
}

const CommandCard = ({ composer }: { composer: ComposerModel }) => {
  const { fx, link, text, setFx, openLinkPanel, input, run } = composer
  const [steps, setSteps] = useState(false)
  const hints = commandHints(text)
  if (run) return <RunCard composer={composer} />
  if (!fx && hints.length === 0) return null
  const dismiss = () => {
    setFx(null)
    setSteps(false)
    input.current?.focus()
  }
  if (!fx)
    return (
      <aside aria-label="Command hints" className="gather-conversation-preview">
        {hints.map((hint) => (
          <p key={hint.name} className="gather-conversation-hint">
            <code>{hint.usage}</code>
          </p>
        ))}
        <CooldownLine composer={composer} kind="effect" />
        <CooldownLine composer={composer} kind="skill" />
      </aside>
    )
  const needsLink = fx.problem === 'needs-link' && !link.ready
  const body = needsLink ? null : COPY[fx.problem === 'needs-link' ? 'empty' : fx.problem]
  return (
    <aside
      aria-label="Command status"
      role="status"
      aria-live="polite"
      className="gather-conversation-preview"
    >
      <header className="gather-conversation-heading">
        <strong>{needsLink ? 'Creating effects needs Link to T3' : `/${fx.kind}`}</strong>
        <button type="button" aria-label="Dismiss" onClick={dismiss}>
          <X size={20} aria-hidden />
        </button>
      </header>
      {needsLink ? (
        <>
          <p className="gather-conversation-hint">
            Your own T3 Code makes the effect. Teammates can still see effects without a link.{' '}
            {REASONS[link.reason]} Your text is kept.
          </p>
          {steps && (
            <ol className="gather-conversation-hint mt-2 list-decimal pl-5">
              {STEPS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={openLinkPanel}
              className="inline-flex items-center gap-2 rounded-xl bg-(--accent) px-3 py-2 text-sm font-medium text-slate-950"
            >
              <Link2 size={16} aria-hidden /> Link now
            </button>
            <button
              type="button"
              aria-expanded={steps}
              onClick={() => setSteps(!steps)}
              className="rounded-xl bg-white/10 px-3 py-2 text-sm"
            >
              How to link
            </button>
          </div>
        </>
      ) : (
        <p className="gather-conversation-hint">{body}</p>
      )}
    </aside>
  )
}

export { CommandCard }
