import { normalizeAvatarPresetId } from '@/shared/lobby/avatar-presets.catalog.ts'
import {
  DEFAULT_MODULAR_AVATAR,
  type ModularAvatarConfig,
} from '@/shared/lobby/modular-avatar.catalog.ts'
import {
  decodeModularAvatar,
  encodeModularAvatar,
  isModularAvatarId,
  modularConfigFromPreset,
  randomModularAvatar,
} from '@/shared/lobby/modular-avatar.helper.ts'

type StudioTab = 'hair' | 'face' | 'body' | 'outfit' | 'accessories' | 'classic'

interface StudioSnapshot {
  readonly mode: 'modular' | 'classic'
  readonly modular: ModularAvatarConfig
  readonly classicId: string
}

const initialStudioSnapshot = (initialPresetId: string): StudioSnapshot => {
  if (isModularAvatarId(initialPresetId)) {
    const modular = decodeModularAvatar(initialPresetId) ?? DEFAULT_MODULAR_AVATAR
    return { mode: 'modular', modular, classicId: 'avatar-1' }
  }
  if (initialPresetId === 'default' || !initialPresetId) {
    return { mode: 'modular', modular: { ...DEFAULT_MODULAR_AVATAR }, classicId: 'avatar-1' }
  }
  const classicId = normalizeAvatarPresetId(initialPresetId)
  return { mode: 'classic', modular: modularConfigFromPreset(classicId), classicId }
}

const applyStudioPatch = (
  current: StudioSnapshot,
  patch: Partial<ModularAvatarConfig>,
): StudioSnapshot => ({
  mode: 'modular',
  classicId: current.classicId,
  modular: { ...current.modular, ...patch },
})

const applyStudioTemplate = (
  current: StudioSnapshot,
  config: ModularAvatarConfig,
): StudioSnapshot => ({
  mode: 'modular',
  classicId: current.classicId,
  modular: { ...config },
})

const applyStudioClassic = (classicId: string): StudioSnapshot => ({
  mode: 'classic',
  classicId,
  modular: modularConfigFromPreset(classicId),
})

const applyStudioRandom = (current: StudioSnapshot, seed: number): StudioSnapshot => ({
  mode: 'modular',
  classicId: current.classicId,
  modular: randomModularAvatar(seed),
})

const studioPresetId = (snapshot: StudioSnapshot): string =>
  snapshot.mode === 'classic' ? snapshot.classicId : encodeModularAvatar(snapshot.modular)

export {
  applyStudioClassic,
  applyStudioPatch,
  applyStudioRandom,
  applyStudioTemplate,
  initialStudioSnapshot,
  studioPresetId,
}
export type { StudioSnapshot, StudioTab }
