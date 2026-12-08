import { useSyncExternalStore } from 'react'
import type { T3LinkService } from './t3-link.service.ts'

const MESSAGES = {
  off: 'Disconnected',
  connecting: 'Checking this computer…',
  active: 'Active provider run in T3',
  idle: 'Connected · no active provider run',
  approval: 'Waiting for T3 approval',
  unavailable: 'Local helper or T3 is unavailable',
} as const

const T3LinkPanel = ({ link }: { link: T3LinkService }) => {
  const state = useSyncExternalStore(link.subscribe, link.get)
  return (
    <section
      aria-label="Link to T3"
      className="flex h-full flex-col gap-4 bg-(--surface) p-5 text-(--text)"
    >
      <h2 className="text-base font-semibold">Link to T3</h2>
      <p className="text-sm opacity-75">
        Share whether a provider is starting or running on this computer. Keeping T3 open does not
        count as activity.
      </p>
      <p className="text-sm opacity-75">
        Start the local helper with <code>pnpm t3-link</code>, then connect and approve access in
        T3.
      </p>
      <output aria-label="T3 link status" className="rounded-xl bg-white/5 p-3 text-sm">
        {MESSAGES[state.status]}
      </output>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={link.connect}
          className="rounded-xl bg-(--accent) px-4 py-2 text-sm font-medium text-slate-950"
        >
          {state.enabled ? 'Approve again' : 'Connect'}
        </button>
        {state.enabled && (
          <button
            type="button"
            onClick={link.disconnect}
            className="rounded-xl bg-white/10 px-4 py-2 text-sm"
          >
            Disconnect
          </button>
        )}
      </div>
      <p className="text-xs opacity-60">
        Only activity and its timestamp are shared with teammates. Disconnect stops activity
        sharing; closing the helper clears its T3 approval.
      </p>
      <h3 className="text-sm font-semibold">Create effects</h3>
      <p className="text-sm opacity-75">
        Type /ai and a short description in the input at the bottom of the office. Your own T3 Code
        designs the effect. Set GATHER_T3_GEN_PROJECT in the helper settings first.
      </p>
      <h3 className="text-sm font-semibold">Ask T3 or an agent</h3>
      <p className="text-sm opacity-75">
        Choose @T3 or @agent in the input at the bottom of the office. Your question and answer stay
        private to this browser and the selected local assistant.
      </p>
      <p className="text-xs opacity-60">
        Configure the helper with an existing T3 conversation and/or an installed ACP agent using
        the repository's T3 link setup guide. T3 uses that conversation's existing permissions.
        Agent permission requests are declined. Each agent question starts a fresh session.
      </p>
    </section>
  )
}

export { T3LinkPanel }
