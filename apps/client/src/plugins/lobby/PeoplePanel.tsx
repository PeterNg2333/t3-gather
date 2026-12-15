import { useRef, useSyncExternalStore } from 'react'
import { Crosshair, MessageSquare, Sprout } from 'lucide-react'
import type { KernelContext, OfficeSnapshot, Teammate } from '@/kernel/sdk.ts'
import { EMPTY_OFFICE_SNAPSHOT } from '@/shared/data/office.dto.ts'
import { activeCrownUid, formatDeskSign } from '@/shared/helpers/office.helper.ts'
import type { LobbyService } from './lobby.service.ts'
import { computeVisibleActionCount, formatMemberStatus } from './people-row.helper.ts'
import { useElementWidth } from './people-row.hooks.ts'
import { PeopleRowActions, type TeammateAction } from './PeopleRowActions.tsx'

const EMPTY_SUBSCRIBE = () => () => {}
const getEmptyOfficeSnapshot = (): OfficeSnapshot => EMPTY_OFFICE_SNAPSHOT

interface PeopleProps {
  ctx: KernelContext
  lobby: LobbyService
}

interface TeammateRowProps extends PeopleProps {
  member: Teammate
  hasCrown: boolean
  deskSign: { emoji: string; text: string } | null
}

const TeammateRow = ({ ctx, lobby, member, hasCrown, deskSign }: TeammateRowProps) => {
  const rowRef = useRef<HTMLElement>(null)
  const rowWidth = useElementWidth(rowRef)

  const games = ctx.host.getState().games
  const farm = games['qq-farm']
  const playingName =
    member.location?.area === 'game' ? games[member.location.gameId]?.name : undefined
  const statusLabel = formatMemberStatus(member, playingName)
  const displayLabel = `${member.displayName}${member.isSelf ? ' (you)' : ''}`

  const actions: TeammateAction[] = member.isSelf
    ? []
    : [
        {
          id: 'message',
          label: 'Message',
          icon: MessageSquare,
          onSelect: () => ctx.events.emit('chat:open-dm', { uid: member.uid }),
        },
        ...(farm
          ? [
              {
                id: 'visit-farm',
                label: 'Visit farm',
                icon: Sprout,
                onSelect: () => ctx.host.launchGame(farm.id, farm.defaultRoomId, member.uid),
              },
            ]
          : []),
        {
          id: 'locate',
          label: 'Locate',
          icon: Crosshair,
          disabled: !member.online || member.location?.area === 'game',
          onSelect: () => lobby.locate(member.uid),
        },
      ]

  const visibleCount = computeVisibleActionCount({
    rowWidth,
    totalActions: actions.length,
    hasAvatar: !member.appearanceRef && Boolean(member.avatar.customImageUrl),
    hasT3Badge: Boolean(member.t3Active),
    hasCrown,
    hasDeskSign: Boolean(deskSign),
  })

  return (
    <article
      ref={rowRef}
      aria-label={member.displayName}
      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
        {!member.appearanceRef && member.avatar.customImageUrl && (
          <img
            src={member.avatar.customImageUrl}
            alt={`${member.displayName}'s avatar`}
            className="h-6 w-6 shrink-0 rounded object-contain"
          />
        )}
        <span
          title={statusLabel}
          aria-label={statusLabel}
          role="img"
          className={`h-2 w-2 shrink-0 rounded-full ${member.online ? 'bg-emerald-400' : 'bg-slate-500'}`}
        />
        <span title={displayLabel} className="truncate text-sm font-medium">
          {displayLabel}
        </span>
        {hasCrown && (
          <span
            title="Roulette winner"
            aria-label="Roulette winner"
            className="shrink-0 text-xs leading-none"
          >
            👑
          </span>
        )}
        {deskSign && (
          <span
            title={`${deskSign.emoji} ${deskSign.text}`}
            aria-label={`Desk sign: ${deskSign.text}`}
            className="max-w-[35%] min-w-0 shrink truncate whitespace-nowrap rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] leading-tight font-medium text-amber-200"
          >
            {deskSign.emoji} {deskSign.text}
          </span>
        )}
        {member.statusText && (
          <span
            aria-label={`${member.displayName}'s personal status`}
            title={member.statusText}
            className="max-w-[45%] truncate text-xs opacity-65"
          >
            {member.statusText}
          </span>
        )}
        {member.t3Active && (
          <span
            title="Active in T3"
            className="shrink-0 rounded bg-emerald-400/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300"
          >
            T3
          </span>
        )}
      </div>
      {actions.length > 0 && <PeopleRowActions actions={actions} visibleCount={visibleCount} />}
    </article>
  )
}

const PeoplePanel = ({ ctx, lobby }: PeopleProps) => {
  const team = useSyncExternalStore(ctx.team.subscribe, ctx.team.get)
  const session = useSyncExternalStore(ctx.session.subscribe, ctx.session.get)
  const officeSnapshot = useSyncExternalStore(
    session?.office ? session.office.snapshot.subscribe : EMPTY_SUBSCRIBE,
    session?.office ? session.office.snapshot.get : getEmptyOfficeSnapshot,
  )
  const crownUid = activeCrownUid(
    officeSnapshot.roulette,
    session?.presence.now() ?? officeSnapshot.roulette?.startedAt ?? 0,
  )
  return (
    <section
      aria-label="People"
      className="flex h-full flex-col gap-3 overflow-y-auto bg-(--surface) p-4 text-(--text)"
    >
      <h2 className="text-sm font-semibold">
        People · {team.filter((member) => member.online).length} online
      </h2>
      <ul className="flex flex-col gap-2">
        {team.map((member) => (
          <li key={member.uid}>
            <TeammateRow
              ctx={ctx}
              lobby={lobby}
              member={member}
              hasCrown={crownUid === member.uid}
              deskSign={formatDeskSign(officeSnapshot.deskSigns[member.uid])}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}

export { PeoplePanel }
