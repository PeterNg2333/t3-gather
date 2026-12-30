import type { RefObject } from 'react'
import type { Readable, Teammate } from '@/kernel/sdk.ts'
import { SHARED_AGENT_CONFIG } from './constants.ts'
import type { BridgeAuthPrompt } from './shared-agent-auth.helper.ts'
import type { SharedConversation } from './shared-agent-storage.helper.ts'
import type { SharedAgentService, SharedAgentSnapshot } from './shared-agent.service.ts'
import { useSharedAgentPanel } from './shared-agent-panel.hook.ts'

const INPUT_CLASS = 'w-full rounded-lg border border-white/15 bg-black/25 px-2.5 py-1.5 text-xs'
const PRIMARY_BTN = 'rounded-lg bg-(--accent) px-3 py-1.5 text-xs font-medium text-slate-950'
const SECONDARY_BTN = 'rounded-lg bg-white/10 px-2.5 py-1.5 text-xs hover:bg-white/15'

const BridgeAuthCard = ({
  prompt,
  myUid,
  busy,
  onApprove,
  onCancel,
}: {
  prompt: BridgeAuthPrompt
  myUid: string | null
  busy: boolean
  onApprove: () => void
  onCancel: () => void
}) => (
  <div className="flex flex-col gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3">
    <div className="text-xs font-semibold">
      Approve local {prompt.role === 'host' ? 'Host Relay' : 'T3 Skill Bridge'} sign-in
    </div>
    <p className="text-xs opacity-85">
      Send your Google-verified Gather credentials to{' '}
      <code>http://127.0.0.1:{prompt.port}/callback</code>
      {myUid ? ` as account ${myUid}` : ''}.
    </p>
    <div className="flex gap-2">
      <button
        type="button"
        disabled={busy || !myUid}
        onClick={onApprove}
        className={`${PRIMARY_BTN} disabled:opacity-50`}
      >
        Approve local CLI
      </button>
      <button type="button" disabled={busy} onClick={onCancel} className={SECONDARY_BTN}>
        Cancel
      </button>
    </div>
  </div>
)

const AccountUidRow = ({
  uid,
  copied,
  onCopy,
}: {
  uid: string
  copied: boolean
  onCopy: () => void
}) => (
  <div className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs">
    <span className="truncate opacity-75">
      Your UID: <code className="opacity-100">{uid}</code>
    </span>
    <button type="button" onClick={onCopy} className={SECONDARY_BTN}>
      {copied ? 'Copied' : 'Copy UID'}
    </button>
  </div>
)

const HostControls = ({
  state,
  teammates,
  copied,
  onToggle,
  onCopy,
  onSelectCaller,
}: {
  state: SharedAgentSnapshot
  teammates: readonly Teammate[]
  copied: boolean
  onToggle: () => void
  onCopy: () => void
  onSelectCaller: (uid: string) => void
}) => {
  const peers = teammates.filter((member) => !member.isSelf)
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium opacity-85">
          Host mode {state.helperModel ? `(${state.helperModel})` : ''}
        </span>
        <button
          type="button"
          disabled={state.busy}
          onClick={onToggle}
          className={`${PRIMARY_BTN} disabled:opacity-50`}
        >
          {state.sharing ? 'Stop sharing' : 'Share this PC’s agent'}
        </button>
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs opacity-75" htmlFor="shared-agent-caller-lock">
          Allowed teammate account
        </label>
        <select
          id="shared-agent-caller-lock"
          value={state.allowedCallerUid}
          onChange={(event) => onSelectCaller(event.target.value)}
          className={INPUT_CLASS}
        >
          <option value="">Any allowlisted teammate with link</option>
          {peers.map((peer) => (
            <option key={peer.uid} value={peer.uid}>
              {peer.displayName} ({peer.uid.slice(0, 8)})
            </option>
          ))}
        </select>
      </div>
      {state.inviteLink && (
        <div className="flex flex-col gap-1">
          <label className="text-xs opacity-75" htmlFor="shared-agent-invite-out">
            Invite link (send to teammate)
          </label>
          <div className="flex gap-1.5">
            <input
              id="shared-agent-invite-out"
              readOnly
              value={state.inviteLink}
              onFocus={(event) => event.target.select()}
              className={`min-w-0 flex-1 ${INPUT_CLASS}`}
            />
            <button type="button" onClick={onCopy} className={SECONDARY_BTN}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}
      {state.hostStatus && (
        <p role="status" className="text-xs opacity-75">
          {state.hostStatus}
        </p>
      )}
    </div>
  )
}

const TranscriptView = ({
  conversation,
  busy,
  logRef,
  onReset,
}: {
  conversation: SharedConversation
  busy: boolean
  logRef: RefObject<HTMLDivElement | null>
  onReset: () => void
}) => (
  <div className="flex min-h-0 flex-1 flex-col gap-2">
    <div className="flex items-center justify-between gap-2 text-xs opacity-70">
      <span className="truncate">Conversation {conversation.id.slice(0, 8)}</span>
      <button
        type="button"
        disabled={busy}
        onClick={onReset}
        className={`${SECONDARY_BTN} disabled:opacity-50`}
      >
        New conversation
      </button>
    </div>
    <div
      ref={logRef}
      role="log"
      aria-label="Shared agent conversation"
      className="flex min-h-[120px] flex-1 flex-col gap-2 overflow-y-auto rounded-xl border border-white/10 bg-black/20 p-2.5 text-xs"
    >
      {conversation.messages.length === 0 && (
        <p className="opacity-60">Ask a question. Follow-ups stay in this conversation.</p>
      )}
      {conversation.messages.map((message, index) => (
        <article
          key={`${message.role}-${index}`}
          className={
            message.role === 'user'
              ? 'self-end rounded-lg bg-(--accent)/20 px-2.5 py-1.5 text-right'
              : 'self-start rounded-lg bg-white/10 px-2.5 py-1.5'
          }
        >
          <div className="mb-0.5 text-[10px] font-semibold opacity-70">
            {message.role === 'user' ? 'You' : (message.host ?? 'Shared Agent')}
          </div>
          <p className="whitespace-pre-wrap break-words">{message.text}</p>
        </article>
      ))}
    </div>
  </div>
)

const SharedAgentPanel = ({
  service,
  team,
}: {
  service: SharedAgentService
  team?: Readable<readonly Teammate[]>
}) => {
  const {
    state,
    teammates,
    question,
    setQuestion,
    copied,
    copiedUid,
    logRef,
    submit,
    copyInvite,
    copyMyUid,
  } = useSharedAgentPanel(service, team)

  return (
    <section
      aria-label="Shared Agent"
      className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto bg-(--surface) p-4 text-(--text)"
    >
      <header className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">Shared Agent</h2>
        <p className="text-xs opacity-75">
          Host an OS-isolated read-only Codex folder agent or paste a teammate’s invite link to ask
          their agent directly over encrypted relay.
        </p>
      </header>

      {state.bridgeAuthPrompt && (
        <BridgeAuthCard
          prompt={state.bridgeAuthPrompt}
          myUid={state.myUid}
          busy={state.busy}
          onApprove={() => void service.approveBridgeAuth()}
          onCancel={service.cancelBridgeAuth}
        />
      )}

      {state.bridgeAuthStatus && (
        <p role="status" className="rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs">
          {state.bridgeAuthStatus}
        </p>
      )}

      {state.myUid && (
        <AccountUidRow uid={state.myUid} copied={copiedUid} onCopy={() => void copyMyUid()} />
      )}

      {(state.helperAvailable || state.sharing) && (
        <HostControls
          state={state}
          teammates={teammates}
          copied={copied}
          onToggle={() => void (state.sharing ? service.stopSharing() : service.startSharing())}
          onCopy={() => void copyInvite()}
          onSelectCaller={service.setAllowedCallerUid}
        />
      )}

      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium opacity-80" htmlFor="shared-agent-invite-in">
          Agent invite link
        </label>
        <input
          id="shared-agent-invite-in"
          placeholder="Paste #shared-agent?... invite link"
          disabled={state.busy}
          value={state.inviteInput}
          onChange={(event) => service.setInviteInput(event.target.value)}
          className={INPUT_CLASS}
        />
      </div>

      {state.conversation && state.activeOwner && (
        <TranscriptView
          conversation={state.conversation}
          busy={state.busy}
          logRef={logRef}
          onReset={service.resetConversation}
        />
      )}

      <form onSubmit={submit} className="flex gap-1.5">
        <input
          aria-label="Shared agent question"
          placeholder="Ask the shared agent…"
          maxLength={SHARED_AGENT_CONFIG.maxQuestionChars}
          disabled={state.busy || !state.activeOwner}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault()
          }}
          className={`min-w-0 flex-1 ${INPUT_CLASS} disabled:opacity-50`}
        />
        <button
          type="submit"
          disabled={state.busy || !question.trim() || !state.activeOwner}
          className={`${PRIMARY_BTN} disabled:opacity-50`}
        >
          Send
        </button>
      </form>

      {state.busy && (
        <p role="status" className="text-xs opacity-75">
          Waiting for a response…
        </p>
      )}
      {state.error && (
        <p role="alert" className="rounded-lg bg-red-500/15 px-2.5 py-1.5 text-xs text-red-200">
          {state.error}
        </p>
      )}
    </section>
  )
}

export { SharedAgentPanel }
