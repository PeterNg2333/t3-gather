import { useState, useSyncExternalStore } from 'react'
import type { KernelContext, Teammate } from '@/kernel/sdk.ts'
import type { LobbyService } from './lobby.service.ts'
import { ProfileForm } from './ProfileForm.tsx'

interface PeopleProps {
  ctx: KernelContext
  lobby: LobbyService
}

const TeammateActions = ({ ctx, lobby, member }: PeopleProps & { member: Teammate }) => {
  const farm = ctx.host.getState().games['qq-farm']
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => ctx.events.emit('chat:open-dm', { uid: member.uid })}
        className="rounded-lg bg-white/10 px-2 py-1 text-xs"
      >
        Message
      </button>
      {farm && (
        <button
          type="button"
          onClick={() => ctx.host.launchGame(farm.id, farm.defaultRoomId, member.uid)}
          className="rounded-lg bg-white/10 px-2 py-1 text-xs"
        >
          Visit farm
        </button>
      )}
      <button
        type="button"
        disabled={!member.online || member.location?.area === 'game'}
        onClick={() => lobby.locate(member.uid)}
        className="rounded-lg bg-white/10 px-2 py-1 text-xs disabled:opacity-30"
      >
        Locate
      </button>
    </div>
  )
}

const TeammateStatus = ({ ctx, member }: Pick<PeopleProps, 'ctx'> & { member: Teammate }) => {
  const location = member.location
  let status = 'Offline'
  if (member.online)
    status =
      location?.area === 'game'
        ? `Playing ${ctx.host.getState().games[location.gameId]?.name ?? location.gameId}`
        : 'In the office'
  return <p className="mt-1 text-xs opacity-60">{status}</p>
}

const TeammateCard = ({ ctx, lobby, member }: PeopleProps & { member: Teammate }) => {
  return (
    <article
      aria-label={member.displayName}
      className="rounded-xl border border-white/10 bg-white/5 p-3"
    >
      <div className="flex items-center gap-2 text-sm font-medium">
        {member.avatar.customImageUrl && (
          <img
            src={member.avatar.customImageUrl}
            alt={`${member.displayName}'s avatar`}
            className="h-9 w-9 object-contain"
          />
        )}
        <span
          aria-hidden="true"
          className={`h-2 w-2 rounded-full ${member.online ? 'bg-emerald-400' : 'bg-slate-500'}`}
        />
        {member.displayName}
        {member.isSelf ? ' (you)' : ''}
      </div>
      <TeammateStatus ctx={ctx} member={member} />
      {member.t3Active && <p className="mt-1 text-xs text-emerald-300">Active in T3</p>}
      {!member.isSelf && <TeammateActions ctx={ctx} lobby={lobby} member={member} />}
    </article>
  )
}

const PeoplePanel = ({ ctx, lobby }: PeopleProps) => {
  const team = useSyncExternalStore(ctx.team.subscribe, ctx.team.get)
  const session = useSyncExternalStore(ctx.session.subscribe, ctx.session.get)
  const [editing, setEditing] = useState(false)
  const self = team.find((member) => member.isSelf) ?? session?.me
  return (
    <section
      aria-label="People"
      className="flex h-full flex-col gap-4 overflow-y-auto bg-(--surface) p-4 text-(--text)"
    >
      <h2 className="text-sm font-semibold">
        People · {team.filter((member) => member.online).length} online
      </h2>
      {self &&
        session &&
        (editing ? (
          <ProfileForm
            user={self}
            session={session}
            onSaved={() => setEditing(false)}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="rounded-lg bg-white/10 px-3 py-2 text-sm"
          >
            Edit profile
          </button>
        ))}
      <ul className="flex flex-col gap-3">
        {team.map((member) => (
          <li key={member.uid}>
            <TeammateCard ctx={ctx} lobby={lobby} member={member} />
          </li>
        ))}
      </ul>
    </section>
  )
}

export { PeoplePanel }
