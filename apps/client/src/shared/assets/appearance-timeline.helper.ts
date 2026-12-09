import type { AppearanceManifest } from './appearance-package.dto.ts'

type Clip = AppearanceManifest['clips'][string][string]
type DirectClip = Extract<Clip, { base: unknown }>
type SelectedFrame = {
  frame: DirectClip['base'][number] | NonNullable<DirectClip['extra']>[number]
  actionId: string
  mirrored: boolean
  layer: 'base' | 'extra'
}

const resolveClip = (
  manifest: AppearanceManifest,
  event: string,
  facing: string,
): { actionId: string; mirrored: boolean; direct: DirectClip } | null => {
  const fallback = event !== 'idle' && manifest.clips.interact ? 'interact' : 'idle'
  const actionId = manifest.clips[event] ? event : (manifest.eventAliases?.[event] ?? fallback)
  const clips = manifest.clips[actionId]?.[facing] ? manifest.clips[actionId] : manifest.clips.idle
  const selected = clips?.[facing]
  if (!selected) return null
  const mirrored = 'mirrorOf' in selected
  const direct = mirrored ? clips[selected.mirrorOf] : selected
  if (!direct || !('base' in direct)) return null
  return { actionId, mirrored, direct }
}

const frameAt = (
  direct: DirectClip,
  elapsedMs: number,
  useExtra: boolean,
): Pick<SelectedFrame, 'frame' | 'layer'> | null => {
  const cycleMs = direct.base.reduce((sum, frame) => sum + frame.durationMs, 0)
  if (cycleMs <= 0) return null
  let cursor = direct.loop
    ? Math.max(0, elapsedMs) % cycleMs
    : Math.min(Math.max(0, elapsedMs), cycleMs - 1)
  const enhanced = useExtra && direct.extra?.length === 4 && direct.base.length === 4
  for (let index = 0; index < direct.base.length; index += 1) {
    const base = direct.base[index]
    const extra = enhanced ? direct.extra?.[index] : undefined
    const baseMs = extra ? extra.splitAtMs : base.durationMs
    if (cursor < baseMs) return { frame: base, layer: 'base' }
    cursor -= baseMs
    if (extra) {
      const extraMs = base.durationMs - extra.splitAtMs
      if (cursor < extraMs) return { frame: extra, layer: 'extra' }
      cursor -= extraMs
    }
  }
  return null
}

const selectAppearanceFrame = (
  manifest: AppearanceManifest,
  event: string,
  facing: string,
  elapsedMs: number,
  useExtra: boolean,
): SelectedFrame | null => {
  const clip = resolveClip(manifest, event, facing)
  if (!clip) return null
  const selected = frameAt(clip.direct, elapsedMs, useExtra)
  return selected ? { ...selected, actionId: clip.actionId, mirrored: clip.mirrored } : null
}

export { selectAppearanceFrame }
export type { SelectedFrame }
