import { useSyncExternalStore } from 'react'
import type { KernelContext } from '@/kernel/sdk.ts'
import { usePortrait } from './lobby-portrait.hooks.ts'

const LobbyPortrait = ({ ctx, open }: { ctx: KernelContext; open: () => void }) => {
  const session = useSyncExternalStore(ctx.session.subscribe, ctx.session.get)
  const online = useSyncExternalStore(ctx.team.subscribe, () =>
    ctx.team.get().some((person) => person.isSelf && person.online),
  )
  const skinId = useSyncExternalStore(ctx.host.subscribe, () => ctx.host.getState().skinId)
  const skins = ctx.host.getState().skins
  const art = usePortrait(session, skins[skinId]?.lobby, skins.default?.lobby)
  const name = session?.me.displayName ?? 'You'
  return (
    <button
      type="button"
      aria-label="Open my profile"
      title={name}
      onClick={open}
      className="flex h-full max-w-full min-w-0 items-center gap-2 justify-self-start px-1 hover:bg-white/10 focus-visible:-outline-offset-2"
    >
      <span className="relative size-[clamp(27px,5cqw,32px)] shrink-0" aria-hidden>
        <span className="gather-portrait-ring relative grid size-full place-items-center overflow-hidden rounded-full border border-[#88b8c4] bg-[#41606d]">
          {art ? (
            <img
              src={art.url}
              alt=""
              draggable={false}
              className={
                art.frame
                  ? 'absolute top-0 left-0 max-w-none [image-rendering:pixelated]'
                  : 'size-full object-contain'
              }
              onLoad={({ currentTarget: image }) => {
                if (!art.frame) return
                const { width, height, index } = art.frame
                const columns = image.naturalWidth / width
                const scale = width === height ? 1 : 1.35
                const row = Math.floor(index / columns)
                const x = (1 - scale) / 2 - (index % columns) * scale
                const y = -row - (scale > 1 ? 0.2 : 0)
                image.style.width = columns * scale * 100 + '%'
                image.style.left = x * 100 + '%'
                image.style.top = y * (height / width) * scale * 100 + '%'
              }}
            />
          ) : (
            name.slice(0, 1)
          )}
        </span>
        <span
          className={`absolute right-0 bottom-0 size-2.5 rounded-full border border-slate-900 ${online ? 'bg-emerald-300' : 'bg-slate-400'}`}
        />
      </span>
      <span className="hidden truncate @min-[620px]:block">{name}</span>
    </button>
  )
}

export { LobbyPortrait }
