import { Bell, Volume2, VolumeX, X } from 'lucide-react'
import { useRef, useState, useSyncExternalStore } from 'react'
import type { KernelContext, OfficeBell, OfficePoll, OfficePort, Teammate } from '@/kernel/sdk.ts'
import { OFFICE_LIMITS } from '@/shared/data/office.dto.ts'
import { formatCountdown } from '@/shared/helpers/office.helper.ts'
import {
  computeBellClapTotal,
  isBellBannerActive,
  isPollActive,
  resolveTeammateName,
} from './office-hub.helper.ts'
import { useModalEscapeFocus, useOfficeTicker } from './office-hub.hooks.ts'
import type { FootVoteCounts, OfficeHubService } from './office-hub.service.ts'

interface OfficeTopbarProps {
  ctx: KernelContext
  service: OfficeHubService
}

const MODAL_CARD_CLASS = [
  'flex max-h-[calc(100vh-var(--gather-safe-bottom,0px)-2rem)] w-full max-w-sm flex-col gap-3',
  'overflow-y-auto rounded-2xl border-2 border-[#d6c18d] bg-[#fff8e6] p-4 text-[#4a3525] shadow-2xl',
].join(' ')

const POLL_PILL_CLASS = [
  'pointer-events-auto flex max-w-[min(26rem,calc(100%-0.5rem))] items-center gap-2 rounded-xl',
  'border border-[#d6c18d] bg-[#fff8e6]/95 px-3 py-1.5 text-xs text-[#4a3525] shadow-md hover:bg-[#fff3d4]',
].join(' ')

const BellPromptModal = ({
  ctx,
  office,
  cooldownSec,
  onClose,
}: {
  ctx: KernelContext
  office: OfficePort | undefined
  cooldownSec: number
  onClose: () => void
}) => {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  useModalEscapeFocus(inputRef, onClose)

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#1c140e]/60 p-3 pb-[calc(var(--gather-safe-bottom,0px)+0.75rem)] backdrop-blur-xs"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Ring Ship-It Bell"
        className={MODAL_CARD_CLASS}
      >
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#4a3525]">
            <Bell size={15} className="text-[#c96a2b]" aria-hidden />
            <h2>Ring Ship-It Bell</h2>
          </div>
          <button
            type="button"
            aria-label="Close Ring Ship-It Bell"
            onClick={onClose}
            className="rounded-lg p-1 text-[#6b523d] hover:bg-[#e9dcc0]"
          >
            <X size={16} aria-hidden />
          </button>
        </header>

        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (!office || cooldownSec > 0) return
            setBusy(true)
            void office
              .ringBell(note.trim())
              .then((rang) => {
                if (rang) {
                  ctx.host.toast('Bell rung!', { tone: 'success' })
                  onClose()
                  return
                }
                ctx.host.toast('Bell is cooling down.', { tone: 'warning' })
              })
              .catch((ringError: unknown) => {
                ctx.host.toast(
                  ringError instanceof Error ? ringError.message : 'Could not ring bell.',
                  { tone: 'error' },
                )
              })
              .finally(() => setBusy(false))
          }}
          className="flex flex-col gap-3"
        >
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-[#6b523d]">
              Note ({note.length}/{OFFICE_LIMITS.bellMessageMax})
            </span>
            <input
              ref={inputRef}
              type="text"
              value={note}
              maxLength={OFFICE_LIMITS.bellMessageMax}
              onChange={(event) => setNote(event.target.value)}
              placeholder="What did you ship?"
              className="rounded-lg border border-[#d6c18d] bg-white px-3 py-2 text-sm text-[#4a3525] placeholder:text-[#9c8469] outline-none focus-visible:border-[#c96a2b]"
            />
          </label>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#d6c18d] bg-[#f4ead2] px-3 py-1.5 text-xs font-medium text-[#513a25] hover:bg-[#eadbc0]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!office || busy || cooldownSec > 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#c95a38] px-3.5 py-1.5 text-xs font-bold text-[#fffaf0] hover:bg-[#b54c2c] disabled:opacity-45"
            >
              <Bell size={13} aria-hidden />
              {cooldownSec > 0 ? `Wait ${cooldownSec}s` : 'Ring Bell'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

const ActivePollPill = ({
  poll,
  footVote,
  now,
  onOpen,
}: {
  poll: OfficePoll
  footVote: FootVoteCounts | null
  now: number
  onOpen: () => void
}) => {
  const tally = footVote?.pollId === poll.id ? footVote : null
  const countA = tally?.countA ?? 0
  const countB = tally?.countB ?? 0
  const totalVotes = countA + countB
  const percentA = totalVotes > 0 ? Math.round((countA / totalVotes) * 100) : 50

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Active Foot Vote: ${poll.question}`}
      className={POLL_PILL_CLASS}
    >
      <span className="max-w-32 truncate font-semibold sm:max-w-44">{poll.question}</span>
      <span className="flex shrink-0 items-center gap-1">
        <span className="font-bold text-[#2b6cb0]">A {countA}</span>
        <span className="flex h-2 w-12 overflow-hidden rounded-full bg-[#e6d7b8]">
          <span className="bg-[#5b9bd5]" style={{ width: `${percentA}%` }} />
          <span className="bg-[#e07a3d]" style={{ width: `${100 - percentA}%` }} />
        </span>
        <span className="font-bold text-[#c05621]">{countB} B</span>
      </span>
      <span className="shrink-0 rounded-md bg-[#efe3c6] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#513a25]">
        {formatCountdown(poll.endsAt - now)}
      </span>
    </button>
  )
}

const BellBannerPill = ({
  bell,
  team,
  clapTotal,
  muted,
  canClap,
  onClap,
  onToggleMute,
}: {
  bell: OfficeBell
  team: readonly Teammate[]
  clapTotal: number
  muted: boolean
  canClap: boolean
  onClap: () => void
  onToggleMute: () => void
}) => (
  <div
    role="status"
    aria-live="polite"
    className="pointer-events-auto flex max-w-[min(28rem,calc(100%-0.5rem))] items-center gap-2 rounded-xl border border-[#d6c18d] bg-[#fff8e6]/95 px-3 py-1.5 text-xs text-[#4a3525] shadow-md"
  >
    <span className="truncate font-semibold">
      🔔 {resolveTeammateName(team, bell.ringerUid)}: {bell.message || 'Shipped!'}
    </span>
    <button
      type="button"
      disabled={!canClap}
      onClick={onClap}
      className="shrink-0 rounded-lg bg-[#e07a3d] px-2 py-0.5 text-[11px] font-bold text-[#fffaf0] hover:bg-[#cc692e] disabled:opacity-40"
    >
      👏 {clapTotal}
    </button>
    <button
      type="button"
      aria-label={muted ? 'Unmute bell sounds' : 'Mute bell sounds'}
      title={muted ? 'Unmute' : 'Mute'}
      onClick={onToggleMute}
      className="shrink-0 rounded-md p-1 text-[#6b523d] hover:bg-[#efe3c6]"
    >
      {muted ? <VolumeX size={13} aria-hidden /> : <Volume2 size={13} aria-hidden />}
    </button>
  </div>
)

const OfficeTopbar = ({ ctx, service }: OfficeTopbarProps) => {
  const state = useSyncExternalStore(service.subscribe, service.get, service.get)
  const session = useSyncExternalStore(ctx.session.subscribe, ctx.session.get, ctx.session.get)
  const team = useSyncExternalStore(ctx.team.subscribe, ctx.team.get, ctx.team.get)
  const shouldTick = Boolean(state.office.poll || state.office.bell || state.bellModalOpen)
  const now = useOfficeTicker(shouldTick, () => service.now(), 1000)

  const poll = isPollActive(state.office.poll, now) ? state.office.poll : null
  const recentBell = isBellBannerActive(state.office.bell, now) ? state.office.bell : null
  const showModal = state.bellModalOpen
  if (!poll && !recentBell && !showModal) return null

  const office = session?.office
  const bellCooldownSec = state.office.bell
    ? Math.max(0, Math.ceil((state.office.bell.rungAt + OFFICE_LIMITS.bellCooldownMs - now) / 1000))
    : 0

  return (
    <>
      {(poll || recentBell) && (
        <div className="pointer-events-none absolute inset-x-2 top-14 z-20 flex flex-wrap items-center justify-center gap-1.5">
          {poll && (
            <ActivePollPill
              poll={poll}
              footVote={state.footVote}
              now={now}
              onOpen={() => ctx.events.emit('office:open-hub', { tab: 'vote' })}
            />
          )}
          {recentBell && (
            <BellBannerPill
              bell={recentBell}
              team={team}
              clapTotal={computeBellClapTotal(recentBell, state.office.bellClaps)}
              muted={state.muted}
              canClap={Boolean(office)}
              onClap={() => {
                if (office) void office.clapBell(recentBell.id)
              }}
              onToggleMute={() => service.setMuted(!state.muted)}
            />
          )}
        </div>
      )}
      {showModal && (
        <BellPromptModal
          ctx={ctx}
          office={office}
          cooldownSec={bellCooldownSec}
          onClose={() => service.setBellModalOpen(false)}
        />
      )}
    </>
  )
}

export { OfficeTopbar }
