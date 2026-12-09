import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Crosshair, Images, MessageSquare, Sprout, WandSparkles } from 'lucide-react'
import type { KernelContext, Teammate } from '@/kernel/sdk.ts'
import type { LobbyService } from './lobby.service.ts'
import { computeVisibleActionCount, formatMemberStatus } from './people-row.helper.ts'
import { PeopleRowActions, type TeammateAction } from './PeopleRowActions.tsx'
import { ProfileForm } from './ProfileForm.tsx'
import { CreatorWizard } from './animation-editor/CreatorWizard.tsx'
import { AppearanceGallery } from './AppearanceGallery.tsx'

interface PeopleProps {
  ctx: KernelContext
  lobby: LobbyService
}

const TeammateRow = ({ ctx, lobby, member }: PeopleProps & { member: Teammate }) => {
  const rowRef = useRef<HTMLElement>(null)
  const [rowWidth, setRowWidth] = useState(0)

  useEffect(() => {
    const element = rowRef.current
    if (!element) return
    const updateWidth = () => {
      const next = Math.round(element.getBoundingClientRect().width)
      setRowWidth((current) => (current === next ? current : next))
    }
    updateWidth()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateWidth)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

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
  })

  return (
    <article
      ref={rowRef}
      aria-label={member.displayName}
      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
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

const CreatorLauncher = ({ uid, ctx, lobby }: { uid: string } & PeopleProps) => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        aria-label="Open Creator wizard"
        title="Open Creator wizard"
        className="rounded-lg bg-white/10 p-2 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-sky-300"
        onClick={() => setOpen(true)}
      >
        <WandSparkles size={18} aria-hidden />
      </button>
      {open && <CreatorWizard uid={uid} ctx={ctx} lobby={lobby} onClose={() => setOpen(false)} />}
    </>
  )
}

const PeoplePanel = ({ ctx, lobby }: PeopleProps) => {
  const team = useSyncExternalStore(ctx.team.subscribe, ctx.team.get)
  const session = useSyncExternalStore(ctx.session.subscribe, ctx.session.get)
  const [editing, setEditing] = useState(false)
  const [galleryOpen, setGalleryOpen] = useState(false)
  const self = team.find((member) => member.isSelf) ?? session?.me
  return (
    <section
      aria-label="People"
      className="flex h-full flex-col gap-3 overflow-y-auto bg-(--surface) p-4 text-(--text)"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">
          People · {team.filter((member) => member.online).length} online
        </h2>
        <div className="flex items-center gap-2">
          {session && (
            <button
              type="button"
              aria-label="Open appearance gallery"
              title="Open appearance gallery"
              className="rounded-lg bg-white/10 p-2 hover:bg-white/15"
              onClick={() => setGalleryOpen(true)}
            >
              <Images size={18} aria-hidden />
            </button>
          )}
          {import.meta.env.DEV && session && (
            <CreatorLauncher key={session.me.uid} uid={session.me.uid} ctx={ctx} lobby={lobby} />
          )}
        </div>
      </div>
      {self &&
        session &&
        (editing ? (
          <ProfileForm
            key={self.uid}
            user={self}
            session={session}
            onSaved={() => setEditing(false)}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/15"
          >
            Edit profile
          </button>
        ))}
      <ul className="flex flex-col gap-2">
        {team.map((member) => (
          <li key={member.uid}>
            <TeammateRow ctx={ctx} lobby={lobby} member={member} />
          </li>
        ))}
      </ul>
      {galleryOpen && session && (
        <AppearanceGallery
          key={session.me.uid}
          ctx={ctx}
          session={session}
          onClose={() => setGalleryOpen(false)}
        />
      )}
    </section>
  )
}

export { PeoplePanel }
