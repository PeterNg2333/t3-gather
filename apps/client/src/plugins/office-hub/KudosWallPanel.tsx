import { Award, Send } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import type { KernelContext, KudosBadgeId, KudosEntry, OfficePort, Teammate } from '@/kernel/sdk.ts'
import { KUDOS_BADGES, OFFICE_LIMITS } from '@/shared/data/office.dto.ts'
import { weeklyKudosLeaderboard } from '@/shared/helpers/office.helper.ts'
import { formatRelativeTime, resolveTeammateName } from './office-hub.helper.ts'
import { useOfficeTicker } from './office-hub.hooks.ts'
import type { OfficeHubService } from './office-hub.service.ts'

interface KudosWallPanelProps {
  ctx: KernelContext
  service: OfficeHubService
}

const NOTE_STYLES = [
  'bg-[#fff7e2] border-[#e2cfa4] text-[#4a3525]',
  'bg-[#f2f6e6] border-[#cbd8b2] text-[#3a4528]',
  'bg-[#fceee6] border-[#e4c2b2] text-[#4f3228]',
] as const

const PIN_COLORS = ['bg-[#d15b47]', 'bg-[#5a8f69]', 'bg-[#d4963a]'] as const

const KudosNoteCard = ({
  entry,
  index,
  team,
  now,
}: {
  entry: KudosEntry
  index: number
  team: readonly Teammate[]
  now: number
}) => {
  const info = KUDOS_BADGES.find((item) => item.id === entry.badge) ?? KUDOS_BADGES[0]
  const paper = NOTE_STYLES[index % NOTE_STYLES.length]
  const pin = PIN_COLORS[index % PIN_COLORS.length]
  return (
    <li className={`relative rounded-lg border px-3 pt-3 pb-2.5 text-xs shadow-sm ${paper}`}>
      <span
        aria-hidden
        className={`absolute top-1.5 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full shadow-xs ${pin}`}
      />
      <div className="flex items-center justify-between gap-2 text-[11px] opacity-80">
        <span className="truncate font-semibold">{resolveTeammateName(team, entry.toUid)}</span>
        <span className="shrink-0 text-[10px]">{formatRelativeTime(entry.createdAt, now)}</span>
      </div>
      <p className="mt-1 break-words text-xs leading-snug font-medium">{entry.message}</p>
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] opacity-75">
        <span>
          {info.emoji} {info.label}
        </span>
        <span className="truncate">from {resolveTeammateName(team, entry.fromUid)}</span>
      </div>
    </li>
  )
}

const KudosComposerForm = ({
  ctx,
  service,
  office,
  team,
  recipients,
  selectedToUid,
  meUid,
}: {
  ctx: KernelContext
  service: OfficeHubService
  office: OfficePort | undefined
  team: readonly Teammate[]
  recipients: readonly Teammate[]
  selectedToUid: string
  meUid: string | null
}) => {
  const [badge, setBadge] = useState<KudosBadgeId>('clutch')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (!office) return
        const cleanMessage = message.trim()
        if (!selectedToUid || selectedToUid === meUid) {
          setError('Pick a teammate first.')
          return
        }
        if (!cleanMessage) {
          setError('Write a short note before pinning.')
          return
        }
        setError(null)
        setBusy(true)
        void office
          .sendKudos({ toUid: selectedToUid, badge, message: cleanMessage })
          .then(() => {
            setMessage('')
            ctx.host.toast(`Pinned a note for ${resolveTeammateName(team, selectedToUid)}`, {
              tone: 'success',
            })
          })
          .catch((sendError: unknown) => {
            setError(sendError instanceof Error ? sendError.message : 'Could not pin note.')
          })
          .finally(() => setBusy(false))
      }}
      className="flex flex-col gap-2"
    >
      <div className="flex items-center gap-2">
        <select
          value={selectedToUid}
          disabled={recipients.length === 0}
          aria-label="Teammate"
          onChange={(event) => service.setKudosRecipient(event.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-[#f5e6cc]/15 bg-[#3a2d24] px-2.5 py-1.5 text-xs text-[#fdf8f0] outline-none focus-visible:border-[#e9b872] disabled:opacity-50"
        >
          {recipients.length === 0 ? (
            <option value="">No other teammates yet</option>
          ) : (
            recipients.map((member) => (
              <option key={member.uid} value={member.uid}>
                To: {member.displayName}
                {member.online ? ' · online' : ''}
              </option>
            ))
          )}
        </select>
        <button
          type="submit"
          disabled={!office || busy || recipients.length === 0}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#d9823b] px-3 py-1.5 text-xs font-semibold text-[#231912] hover:bg-[#e5934e] disabled:opacity-40"
        >
          <Send size={12} aria-hidden />
          {busy ? 'Pinning...' : 'Pin note'}
        </button>
      </div>

      <div className="flex flex-wrap gap-1">
        {KUDOS_BADGES.map((item) => {
          const active = badge === item.id
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setBadge(item.id)}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                active
                  ? 'bg-[#fff7e2] text-[#4a3525]'
                  : 'bg-[#3a2d24] text-[#e6d7c3] hover:bg-[#49392e]'
              }`}
            >
              <span aria-hidden>{item.emoji}</span>
              <span>{item.label}</span>
            </button>
          )
        })}
      </div>

      <div className="relative">
        <input
          type="text"
          aria-label="Message"
          value={message}
          maxLength={OFFICE_LIMITS.kudosMessageMax}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Write a short thank-you note..."
          className="w-full rounded-lg border border-[#f5e6cc]/15 bg-[#3a2d24] px-2.5 py-1.5 pr-12 text-xs text-[#fdf8f0] placeholder:text-[#c7b59e]/60 outline-none focus-visible:border-[#e9b872]"
        />
        <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[10px] text-[#c7b59e]/70 tabular-nums">
          {message.length}/{OFFICE_LIMITS.kudosMessageMax}
        </span>
      </div>

      {error && (
        <p role="alert" className="text-xs text-[#f29b88]">
          {error}
        </p>
      )}
    </form>
  )
}

const KudosWallPanel = ({ ctx, service }: KudosWallPanelProps) => {
  const state = useSyncExternalStore(service.subscribe, service.get, service.get)
  const session = useSyncExternalStore(ctx.session.subscribe, ctx.session.get, ctx.session.get)
  const team = useSyncExternalStore(ctx.team.subscribe, ctx.team.get, ctx.team.get)
  const now = useOfficeTicker(true, () => service.now(), 30_000)

  const meUid = session?.me.uid ?? null
  const recipients = team.filter((member) => !member.isSelf && member.uid !== meUid)
  const selectedToUid =
    state.kudosRecipient && recipients.some((member) => member.uid === state.kudosRecipient)
      ? state.kudosRecipient
      : (recipients[0]?.uid ?? '')
  const leaders = weeklyKudosLeaderboard(state.office.kudos, now).slice(0, 3)
  const feed = state.office.kudos

  return (
    <section
      aria-label="Kudos Wall"
      className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto bg-(--surface) p-3.5 text-(--text)"
    >
      {leaders.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#f5e6cc]/12 pb-2.5 text-xs">
          <span className="inline-flex items-center gap-1 font-medium text-[#e9c48c]">
            <Award size={13} aria-hidden />
            This week:
          </span>
          {leaders.map((leader, index) => (
            <span
              key={leader.uid}
              className="rounded-md bg-[#42352c] px-2 py-0.5 text-[11px] text-[#fdf8f0]"
            >
              {index + 1}. {resolveTeammateName(team, leader.uid)} ({leader.count})
            </span>
          ))}
        </div>
      )}

      <KudosComposerForm
        ctx={ctx}
        service={service}
        office={session?.office}
        team={team}
        recipients={recipients}
        selectedToUid={selectedToUid}
        meUid={meUid}
      />

      <div className="flex flex-1 flex-col gap-2 rounded-xl border border-[#8d6b47]/40 bg-[#4b392b] p-2.5 shadow-inner">
        <div className="flex items-center justify-between text-[11px] font-medium text-[#e7d4b8]">
          <span>Board</span>
          <span>{feed.length} pinned</span>
        </div>
        {feed.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-[#c7a87d]/25 py-8 text-xs text-[#d6c2a5]/70">
            No notes pinned yet.
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-2">
            {feed.map((entry, index) => (
              <KudosNoteCard key={entry.id} entry={entry} index={index} team={team} now={now} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

export { KudosWallPanel }
