import { ACTION_PATTERN } from '@/shared/assets/action-pattern.helper.ts'
import type { AssetManifest, AssetRef } from '@/shared/assets/manifest.dto.ts'
import type { AvatarSpec, Facing } from '@/shared/types.ts'
import type { AvatarArt } from './avatar-art.dto.ts'
import type { LobbyTheme } from './theme.dto.ts'

const WALK_SHEET = { columns: 3, frames: 12, rows: { down: 0, left: 1, right: 2, up: 3 } }
const SAFE_URL = /^(https:\/\/|\/|\.\/|data:image\/(png|webp|jpeg|svg\+xml);base64,)/i

/* @bypass maintainable/single-use-helper -- Resolves an animation reference to its first frame. */
const firstFrame = (manifest: AssetManifest, ref: AssetRef) => {
  if (!('animation' in ref)) return ref
  const frames = manifest.animations?.[ref.animation]?.frames
  if (!frames) return null
  return Array.isArray(frames) ? frames[0] : { asset: frames.asset, frame: frames.start }
}

type ThemeArt = Omit<AvatarArt, 'tint'>
type SheetSource = Extract<AssetManifest['assets'][string], { kind: 'spritesheet' }>

/* @bypass maintainable/single-use-helper -- Keeps walk-sheet geometry apart from theme lookup. */
const sliceSheet = (source: SheetSource, frame: number | undefined, facing: Facing) => {
  const walkSheet = frame === undefined && (source.frameCount ?? 0) >= WALK_SHEET.frames
  return {
    walkSheet,
    frame: {
      width: source.frameWidth,
      height: source.frameHeight,
      index: walkSheet ? WALK_SHEET.rows[facing] * WALK_SHEET.columns : (frame ?? 0),
    },
  }
}

/* @bypass maintainable/single-use-helper -- Tries one theme; the caller falls back across themes. */
const fromTheme = (
  theme: LobbyTheme | undefined,
  presetId: string,
  facing: Facing,
): ThemeArt | null => {
  const art = theme?.avatars?.[presetId] ?? theme?.avatars?.default
  if (!theme || !art) return null
  const directional = 'down' in art
  const ref = firstFrame(theme.manifest, directional ? art[facing] : art)
  const source = ref ? theme.manifest.assets[ref.asset] : undefined
  if (!ref || !source || source.kind === 'atlas' || typeof ref.frame === 'string') return null
  const flipX = !directional && facing === 'left'
  const pixel = source.filter === 'pixel'
  if (source.kind !== 'spritesheet') return { url: source.url, frame: null, flipX, pixel }
  const sheet = sliceSheet(source, ref.frame, facing)
  return { url: source.url, frame: sheet.frame, flipX: !sheet.walkSheet && flipX, pixel }
}

const resolveAvatarArt = (
  spec: AvatarSpec,
  facing: Facing,
  themes: readonly (LobbyTheme | undefined)[],
): AvatarArt | null => {
  const tint = spec.tint ?? null
  const actions = spec.customActionImageUrl?.trim()
  if (actions && SAFE_URL.test(actions)) {
    const size = ACTION_PATTERN.frameSize
    const frame = { width: size, height: size, index: 0 }
    return { url: actions, frame, flipX: facing === 'left', pixel: true, tint }
  }
  const custom = spec.customImageUrl?.trim()
  if (custom && SAFE_URL.test(custom)) {
    return { url: custom, frame: null, flipX: facing === 'left', pixel: false, tint }
  }
  for (const theme of themes) {
    const art = fromTheme(theme, spec.presetId, facing)
    if (art) return { ...art, tint }
  }
  return null
}

export { resolveAvatarArt }
