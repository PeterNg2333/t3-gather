import { Link2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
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
  'Start the helper: corepack pnpm t3-link',
  'Open Link to T3 from the dock and press Connect.',
  'Approve Read only access in T3, then come back here.',
]

const COPY = {
  empty: 'Add a short description after the command, for example: /ai fireworks over the cafe.',
  'too-long': `Keep the description to ${CHAT_CONFIG.commandPromptMax} characters or fewer.`,
  'not-ready': 'Skill generation arrives in a later update. Your text is kept.',
} as const

const clock = (ms: number): string => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

const CooldownLine = ({ composer }: { composer: ComposerModel }) => {
  const { cooldown } = composer
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!cooldown) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [cooldown])
  if (!cooldown || cooldown.until <= now) return null
  return (
    <p className="gather-conversation-hint mt-1 text-xs opacity-80">
      {cooldown.reason === 'daily'
        ? 'Daily effect limit reached. Resets 00:00 UTC.'
        : `Next effect in ${clock(cooldown.until - now)}`}
    </p>
  )
}

const RunCard = ({ composer }: { composer: ComposerModel }) => {
  const { run, fxActive, cancelFx, retryFx, dismissRun } = composer
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!fxActive) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [fxActive])
  if (!run) return null
  const seconds = Math.max(0, Math.floor((now - run.startedAt) / 1000))
  const copy = {
    generating: `Your T3 Code is designing your effect… ${seconds} s`,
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
        <strong>/ai</strong>
        <button type="button" aria-label="Dismiss" disabled={fxActive} onClick={dismissRun}>
          <X size={20} aria-hidden />
        </button>
      </header>
      <p className="gather-conversation-hint">{copy}</p>
      {!fxActive && <CooldownLine composer={composer} />}
      {fxActive && (
        <p className="gather-conversation-hint mt-1 text-xs opacity-70">
          Cancelling does not stop a T3 run that already started.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {fxActive && (
          <button
            type="button"
            onClick={cancelFx}
            className="rounded-xl bg-white/10 px-3 py-2 text-sm"
          >
            Cancel
          </button>
        )}
        {run.phase === 'error' && (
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
              onClick={composer.openLinkPanel}
              className="rounded-xl bg-white/10 px-3 py-2 text-sm"
            >
              Open Link to T3
            </button>
          </>
        )}
      </div>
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
        <CooldownLine composer={composer} />
      </aside>
    )
  const needsLink = fx.problem === 'needs-link' && !link.ready
  const body = needsLink ? null : COPY[fx.problem === 'needs-link' ? 'not-ready' : fx.problem]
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
