import { useEffect, useState, useSyncExternalStore } from 'react'
import type { KernelContext, SessionPort } from '@/kernel/sdk.ts'
import { resolveAvatarArt } from '@/shared/lobby/avatar-art.helper.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'

const usePortrait = (session: SessionPort | null, theme?: LobbyTheme, fallback?: LobbyTheme) => {
  const ref = session?.me.appearanceRef
  const personal = session?.personalAppearance
  const [thumbnail, setThumbnail] = useState<{ key: typeof ref; url: string } | null>(null)
  useEffect(() => {
    if (ref?.source !== 'personal' || !personal) return
    let disposed = false
    let url: string | undefined
    const load = async () => {
      const manifest = await personal.manifest(ref)
      if (!manifest || disposed) return
      const blob = await personal.payload(ref, manifest.thumbnailId, 'gallery')
      if (!blob || disposed) return
      url = URL.createObjectURL(blob)
      setThumbnail({ key: ref, url })
    }
    void load().catch(() => undefined)
    return () => {
      disposed = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [personal, ref])
  if (ref?.source === 'personal' && thumbnail?.key === ref) return thumbnail
  if (ref?.source === 'official') {
    const pack =
      theme?.appearancePackages?.[ref.packageId] ?? fallback?.appearancePackages?.[ref.packageId]
    const key = pack?.payloads.find((item) => item.id === pack.thumbnailId)?.assetKey
    if (key) {
      const image =
        theme?.appearanceAssets?.[key] ??
        theme?.manifest.assets[key] ??
        fallback?.appearanceAssets?.[key] ??
        fallback?.manifest.assets[key]
      if (image) return { url: image.url }
    }
  }
  return session && resolveAvatarArt(session.me.avatar, 'down', [theme, fallback])
}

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
      className="flex h-full min-w-0 items-center gap-2 justify-self-start px-1 hover:bg-white/10 focus-visible:-outline-offset-2"
    >
      <span className="relative size-[clamp(27px,5cqw,32px)] shrink-0" aria-hidden>
        <span className="relative grid size-full place-items-center overflow-hidden rounded-full border border-[#88b8c4] bg-[#41606d]">
          {art ? (
            <img
              src={art.url}
              alt=""
              draggable={false}
              className={
                'frame' in art && art.frame
                  ? 'absolute top-0 left-0 max-w-none [image-rendering:pixelated]'
                  : 'size-full object-contain'
              }
              onLoad={({ currentTarget: image }) => {
                if (!('frame' in art) || !art.frame) return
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
