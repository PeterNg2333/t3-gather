import { useState, type FormEvent } from 'react'
import type { Readable, Teammate } from '@/kernel/sdk.ts'
import { formatCliConnectCommand, formatT3CodeConnectPrompt } from './agent-card.helper.ts'
import { useAgentDirectoryPanel, usePairingCodePreview } from './agent-directory-panel.hook.ts'
import type { AgentDirectoryService } from './agent-directory.service.ts'
import { AGENT_CAPABILITY_LABELS, AGENT_PANEL_CLASSES } from './constants.ts'
import type { PublishedAgentCard } from './types.ts'

const AgentCardItem = ({
  card,
  ownerLabel,
  isMine,
  copiedKey,
  onCopy,
}: {
  card: PublishedAgentCard
  ownerLabel: string | null
  isMine: boolean
  copiedKey: string | null
  onCopy(key: string, text: string): void
}) => {
  const promptKey = `prompt:${card.ownerUid}`
  const cliKey = `cli:${card.ownerUid}`
  return (
    <article className={AGENT_PANEL_CLASSES.card}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">
            {card.displayName}
            {isMine && <span className="ml-1.5 text-[10px] opacity-70">(You)</span>}
          </div>
          <div className="truncate text-[11px] opacity-65">
            Published by {ownerLabel ?? card.ownerUid}
          </div>
        </div>
        <code className="shrink-0 rounded bg-black/30 px-1.5 py-0.5 text-[11px]">
          {card.shortFingerprint}
        </code>
      </div>
      <div className="flex flex-wrap gap-1">
        {card.capabilities.map((capability) => (
          <span key={capability} className={AGENT_PANEL_CLASSES.badge}>
            {AGENT_CAPABILITY_LABELS[capability]}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => onCopy(promptKey, formatT3CodeConnectPrompt(card))}
          className={AGENT_PANEL_CLASSES.primaryButton}
        >
          {copiedKey === promptKey ? 'Copied prompt' : 'Copy T3 prompt'}
        </button>
        <button
          type="button"
          onClick={() => onCopy(cliKey, formatCliConnectCommand(card))}
          className={AGENT_PANEL_CLASSES.secondaryButton}
        >
          {copiedKey === cliKey ? 'Copied CLI' : 'Copy CLI'}
        </button>
      </div>
    </article>
  )
}

const PublishCardForm = ({
  hasMyCard,
  busy,
  onPublish,
  onUnpublish,
  onInputChange,
}: {
  hasMyCard: boolean
  busy: boolean
  onPublish(code: string): Promise<boolean>
  onUnpublish(): Promise<boolean>
  onInputChange(): void
}) => {
  const [input, setInput] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const { preview, previewError } = usePairingCodePreview(input)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!input.trim() || busy) return
    setStatus(null)
    const saved = await onPublish(input)
    if (saved) {
      setInput('')
      setStatus('Public agent card published.')
    }
  }

  const remove = async () => {
    if (busy) return
    setStatus(null)
    const removed = await onUnpublish()
    if (removed) setStatus('Your agent card is hidden.')
  }

  return (
    <form onSubmit={(event) => void submit(event)} className={AGENT_PANEL_CLASSES.card}>
      <label className="text-xs font-semibold" htmlFor="t3-agent-pairing-code">
        Publish my public agent card
      </label>
      <p className="text-[11px] opacity-70">
        Run <code>t3-agent host setup</code> locally and paste the <code>t3p1:...</code> public
        code. No secrets or private keys are accepted.
      </p>
      <textarea
        id="t3-agent-pairing-code"
        rows={2}
        placeholder="Paste t3p1:... host pairing code"
        disabled={busy}
        value={input}
        onChange={(event) => {
          setInput(event.target.value)
          onInputChange()
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault()
        }}
        className={AGENT_PANEL_CLASSES.input}
      />
      {preview && (
        <div className="rounded-lg bg-black/25 px-2.5 py-1.5 text-[11px]">
          Verified: <strong>{preview.displayName}</strong> · <code>{preview.shortFingerprint}</code>
        </div>
      )}
      {previewError && (
        <p role="alert" className={AGENT_PANEL_CLASSES.errorBanner}>
          {previewError}
        </p>
      )}
      {status && (
        <p role="status" className={AGENT_PANEL_CLASSES.statusBanner}>
          {status}
        </p>
      )}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="submit"
          disabled={busy || !preview}
          className={AGENT_PANEL_CLASSES.primaryButton}
        >
          {hasMyCard ? 'Update card' : 'Publish card'}
        </button>
        {hasMyCard && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void remove()}
            className={AGENT_PANEL_CLASSES.secondaryButton}
          >
            Hide my card
          </button>
        )}
      </div>
    </form>
  )
}

const AgentDirectoryPanel = ({
  service,
  team,
}: {
  service: AgentDirectoryService
  team?: Readable<readonly Teammate[]>
}) => {
  const { state, ownerNames, copiedKey, handleCopy } = useAgentDirectoryPanel(service, team)

  return (
    <section aria-label="T3 Agents" className={AGENT_PANEL_CLASSES.section}>
      <header className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">T3 Agents</h2>
        <p className="text-xs opacity-75">
          Zero-Trust public pairing directory. Copy a teammate’s card into your local T3 Code to
          connect over end-to-end encrypted <code>t3-agent</code>.
        </p>
      </header>

      {state.error && (
        <p role="alert" className={AGENT_PANEL_CLASSES.errorBanner}>
          {state.error}
        </p>
      )}

      {state.signedIn && (
        <PublishCardForm
          hasMyCard={state.myCard !== null}
          busy={state.busy}
          onPublish={(code) => service.publish(code)}
          onUnpublish={() => service.unpublish()}
          onInputChange={() => service.clearError()}
        />
      )}

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold opacity-80">Published Teammate Agents</h3>
        {state.loading && <p className="text-xs opacity-65">Loading agent cards…</p>}
        {!state.loading && state.cards.length === 0 && (
          <p className="text-xs opacity-65">
            No public T3 agents published yet. Publish your <code>t3p1:</code> host code above to
            let teammates find you.
          </p>
        )}
        {state.cards.map((card) => (
          <AgentCardItem
            key={card.ownerUid}
            card={card}
            ownerLabel={ownerNames.get(card.ownerUid) ?? null}
            isMine={card.ownerUid === state.myUid}
            copiedKey={copiedKey}
            onCopy={handleCopy}
          />
        ))}
      </div>
    </section>
  )
}

export { AgentDirectoryPanel }
