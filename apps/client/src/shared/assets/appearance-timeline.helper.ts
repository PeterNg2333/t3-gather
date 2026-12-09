import type { AppearanceManifest } from './appearance-package.dto.ts'

type Clip = AppearanceManifest['clips'][string][string]
type DirectClip = Extract<Clip, { base: unknown }>
type SelectedFrame = {
  frame: DirectClip['base'][number] | NonNullable<DirectClip['extra']>[number]
  actionId: string
  mirrored: boolean
  layer: 'base' | 'extra'
}

const selectAppearanceFrame = (
  manifest: AppearanceManifest,
  event: string,
  facing: string,
  elapsedMs: number,
  useExtra: boolean,
): SelectedFrame | null => {
  const actionId = manifest.clips[event] ? event : (manifest.eventAliases?.[event] ?? 'idle')
  const clips = manifest.clips[actionId]?.[facing] ? manifest.clips[actionId] : manifest.clips.idle
  const selected = clips?.[facing]
  if (!selected) return null
  const mirrored = 'mirrorOf' in selected
  const direct = mirrored ? clips[selected.mirrorOf] : selected
  if (!direct || !('base' in direct)) return null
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
    if (cursor < baseMs) return { frame: base, actionId, mirrored, layer: 'base' }
    cursor -= baseMs
    if (extra) {
      const extraMs = base.durationMs - extra.splitAtMs
      if (cursor < extraMs) return { frame: extra, actionId, mirrored, layer: 'extra' }
      cursor -= extraMs
    }
  }
  return null
}

export { selectAppearanceFrame }
export type { SelectedFrame }
