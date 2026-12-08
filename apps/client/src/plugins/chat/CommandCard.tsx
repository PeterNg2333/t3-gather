import { Link2, X } from 'lucide-react'
import { useState } from 'react'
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
  'not-ready':
    'Link to T3 is connected. Effect and skill generation arrives in the next update. Your text is kept.',
} as const

const CommandCard = ({ composer }: { composer: ComposerModel }) => {
  const { fx, link, text, setFx, openLinkPanel, input } = composer
  const [steps, setSteps] = useState(false)
  const hints = commandHints(text)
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
