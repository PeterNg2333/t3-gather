import { useEffect, useState } from 'react'
import type { SessionPort } from '@/kernel/sdk.ts'
import type { AvatarArt } from '@/shared/lobby/avatar-art.dto.ts'
import { resolveAvatarArt } from '@/shared/lobby/avatar-art.helper.ts'
import { stripLegacyAvatarMedia } from '@/shared/lobby/avatar-presets.catalog.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'

type PortraitArt = { url: string; frame?: AvatarArt['frame'] }

const resolveOfficialThumbnail = (
  packageId: string,
  themes: readonly (LobbyTheme | undefined)[],
): { url: string } | null => {
  const pack = themes.map((t) => t?.appearancePackages?.[packageId]).find(Boolean)
  const key = pack?.payloads.find((item) => item.id === pack.thumbnailId)?.assetKey
  if (!key) return null
  for (const t of themes) {
    const image = t?.appearanceAssets?.[key] ?? t?.manifest.assets[key]
    if (image) return { url: image.url }
  }
  return null
}

const usePortrait = (
  session: SessionPort | null,
  theme?: LobbyTheme,
  fallback?: LobbyTheme,
): PortraitArt | null => {
  const ref = session?.me.appearanceRef
  const personal = session?.personalAppearance
  const [thumbnail, setThumbnail] = useState<{ key: typeof ref; url: string } | null>(null)
  useEffect(() => {
    if (ref?.source !== 'personal' || !personal) return
    let disposed = false
    let url: string | undefined
    void (async () => {
      const manifest = await personal.manifest(ref)
      if (!manifest || disposed) return
      const blob = await personal.payload(ref, manifest.thumbnailId, 'gallery')
      if (!blob || disposed) return
      url = URL.createObjectURL(blob)
      setThumbnail({ key: ref, url })
    })().catch(() => undefined)
    return () => {
      disposed = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [personal, ref])
  if (ref?.source === 'personal' && thumbnail?.key === ref) return thumbnail
  if (ref?.source === 'official') {
    const official = resolveOfficialThumbnail(ref.packageId, [theme, fallback])
    if (official) return official
  }
  if (!session) return null
  const portraitAvatar =
    ref?.source === 'default'
      ? stripLegacyAvatarMedia(session.me.avatar, session.me.avatar.presetId)
      : session.me.avatar
  return resolveAvatarArt(portraitAvatar, 'down', [theme, fallback])
}

export { resolveOfficialThumbnail, usePortrait }
