import type { AssetManifest } from '@/shared/assets/manifest.dto.ts'
import { LOBBY_FALLBACK } from '@/shared/constants.ts'

const prefixFrame = <T extends { asset: string }>(frame: T): T => ({
  ...frame,
  asset: `${LOBBY_FALLBACK.keyPrefix}${frame.asset}`,
})

const mergeFallbackManifest = (target: AssetManifest, fallback: AssetManifest): void => {
  for (const [key, source] of Object.entries(fallback.assets)) {
    target.assets[`${LOBBY_FALLBACK.keyPrefix}${key}`] = source
  }
  for (const [key, spec] of Object.entries(fallback.animations ?? {})) {
    target.animations = {
      ...target.animations,
      [`${LOBBY_FALLBACK.keyPrefix}${key}`]: {
        ...spec,
        frames: Array.isArray(spec.frames)
          ? spec.frames.map(prefixFrame)
          : prefixFrame(spec.frames),
      },
    }
  }
}

export { mergeFallbackManifest }
