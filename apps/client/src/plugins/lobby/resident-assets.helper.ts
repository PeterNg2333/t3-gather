import type {
  AnimationSpec,
  AssetManifest,
  AssetRef,
  AssetSource,
} from '@/shared/assets/manifest.dto.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'

const residentManifest = (theme: Pick<LobbyTheme, 'manifest' | 'avatars'>): AssetManifest => {
  const assets: Record<string, AssetSource> = {}
  const animations: Record<string, AnimationSpec> = {}
  const assetKeys = new Set<string>()
  const references: AssetRef[] = Object.values(theme.avatars ?? {}).flatMap((art) =>
    'down' in art ? Object.values(art) : [art],
  )
  for (const reference of references) {
    if ('asset' in reference) {
      assetKeys.add(reference.asset)
      continue
    }
    const animation = theme.manifest.animations?.[reference.animation]
    if (!animation) continue
    animations[reference.animation] = animation
    const frames = Array.isArray(animation.frames) ? animation.frames : [animation.frames]
    for (const frame of frames) {
      assetKeys.add(frame.asset)
    }
  }
  for (const key of assetKeys) {
    const source = theme.manifest.assets[key]
    if (source) assets[key] = source
  }
  return { assets, animations }
}

export { residentManifest }
