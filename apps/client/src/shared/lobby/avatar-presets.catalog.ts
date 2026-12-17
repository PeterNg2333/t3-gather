import type { AvatarSpec } from '@/shared/types.ts'
import { isModularAvatarId } from './modular-avatar.helper.ts'

interface AvatarPresetOption {
  readonly id: string
  readonly label: string
}

const AVATAR_PRESETS: readonly AvatarPresetOption[] = [
  { id: 'avatar-1', label: 'Gray Hoodie' },
  { id: 'avatar-2', label: 'Forest Sweater' },
  { id: 'avatar-3', label: 'Sunny Glasses' },
  { id: 'avatar-4', label: 'Red Cap' },
  { id: 'avatar-5', label: 'Coral Sweater' },
  { id: 'avatar-6', label: 'Lavender Buns' },
  { id: 'avatar-7', label: 'Sky Cardigan' },
  { id: 'avatar-8', label: 'Silver Jacket' },
] as const

const AVATAR_PRESET_IDS: readonly string[] = AVATAR_PRESETS.map((preset) => preset.id)

const DEFAULT_AVATAR_PRESET_ID = AVATAR_PRESETS[0].id

const normalizeAvatarPresetId = (presetId: string): string =>
  AVATAR_PRESET_IDS.includes(presetId) ? presetId : DEFAULT_AVATAR_PRESET_ID

const avatarPresetLabel = (presetId: string): string => {
  if (isModularAvatarId(presetId)) return 'Custom Character'
  return AVATAR_PRESETS.find((preset) => preset.id === presetId)?.label ?? presetId
}

const stripLegacyAvatarMedia = (avatar: AvatarSpec, presetId: string): AvatarSpec => {
  const next: AvatarSpec = { presetId }
  if (avatar.mountAssetId) next.mountAssetId = avatar.mountAssetId
  if (avatar.tint) next.tint = avatar.tint
  if (avatar.pattern) next.pattern = avatar.pattern
  return next
}

export {
  AVATAR_PRESETS,
  AVATAR_PRESET_IDS,
  DEFAULT_AVATAR_PRESET_ID,
  avatarPresetLabel,
  normalizeAvatarPresetId,
  stripLegacyAvatarMedia,
}
export type { AvatarPresetOption }
