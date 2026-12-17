import {
  DEFAULT_MODULAR_AVATAR,
  MODULAR_ACCESSORIES,
  MODULAR_BOTTOMS,
  MODULAR_BOTTOM_COLORS,
  MODULAR_CLOTHING_COLORS,
  MODULAR_FACES,
  MODULAR_HAIRS,
  MODULAR_HAIR_COLORS,
  MODULAR_SKIN_TONES,
  MODULAR_TEMPLATES,
  MODULAR_TOPS,
  type ModularAvatarConfig,
} from './modular-avatar.catalog.ts'

const MODULAR_PREFIX = 'm1.'

const PRESET_TO_TEMPLATE: Readonly<Record<string, number>> = {
  default: 0,
  'avatar-1': 0,
  'avatar-2': 1,
  'avatar-3': 2,
  'avatar-4': 3,
  'avatar-5': 4,
  'avatar-6': 5,
  'avatar-7': 6,
  'avatar-8': 7,
}

const clampIndex = (value: number, max: number): number => {
  if (!Number.isInteger(value) || value < 0) return 0
  return value < max ? value : value % max
}

const normalizeModularAvatar = (config: Partial<ModularAvatarConfig>): ModularAvatarConfig => ({
  hair: clampIndex(config.hair ?? DEFAULT_MODULAR_AVATAR.hair, MODULAR_HAIRS.length),
  hairColor: clampIndex(
    config.hairColor ?? DEFAULT_MODULAR_AVATAR.hairColor,
    MODULAR_HAIR_COLORS.length,
  ),
  face: clampIndex(config.face ?? DEFAULT_MODULAR_AVATAR.face, MODULAR_FACES.length),
  skin: clampIndex(config.skin ?? DEFAULT_MODULAR_AVATAR.skin, MODULAR_SKIN_TONES.length),
  top: clampIndex(config.top ?? DEFAULT_MODULAR_AVATAR.top, MODULAR_TOPS.length),
  topColor: clampIndex(
    config.topColor ?? DEFAULT_MODULAR_AVATAR.topColor,
    MODULAR_CLOTHING_COLORS.length,
  ),
  bottom: clampIndex(config.bottom ?? DEFAULT_MODULAR_AVATAR.bottom, MODULAR_BOTTOMS.length),
  bottomColor: clampIndex(
    config.bottomColor ?? DEFAULT_MODULAR_AVATAR.bottomColor,
    MODULAR_BOTTOM_COLORS.length,
  ),
  accessory: clampIndex(
    config.accessory ?? DEFAULT_MODULAR_AVATAR.accessory,
    MODULAR_ACCESSORIES.length,
  ),
})

const isModularAvatarId = (presetId: string): boolean => presetId.startsWith(MODULAR_PREFIX)

const encodeModularAvatar = (input: ModularAvatarConfig): string => {
  const config = normalizeModularAvatar(input)
  return [
    'm1',
    config.hair,
    config.hairColor,
    config.face,
    config.skin,
    config.top,
    config.topColor,
    config.bottom,
    config.bottomColor,
    config.accessory,
  ].join('.')
}

const SEGMENT_PATTERN = /^\d{1,3}$/

const decodeModularAvatar = (presetId: string): ModularAvatarConfig | null => {
  if (!isModularAvatarId(presetId)) return null
  const parts = presetId.split('.')
  if (parts.length !== 10 || parts[0] !== 'm1') return null
  const rawSegments = parts.slice(1)
  if (rawSegments.some((segment) => !SEGMENT_PATTERN.test(segment))) return null
  const values = rawSegments.map((segment) => Number(segment))
  return normalizeModularAvatar({
    hair: values[0],
    hairColor: values[1],
    face: values[2],
    skin: values[3],
    top: values[4],
    topColor: values[5],
    bottom: values[6],
    bottomColor: values[7],
    accessory: values[8],
  })
}

const modularConfigFromPreset = (presetId: string): ModularAvatarConfig => {
  const decoded = decodeModularAvatar(presetId)
  if (decoded) return decoded
  const templateIndex = PRESET_TO_TEMPLATE[presetId] ?? 0
  return { ...MODULAR_TEMPLATES[templateIndex].config }
}

const randomModularAvatar = (seed: number): ModularAvatarConfig => {
  let state = Math.floor(seed) >>> 0 || 1
  const next = (max: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state % max
  }
  return {
    hair: next(MODULAR_HAIRS.length),
    hairColor: next(MODULAR_HAIR_COLORS.length),
    face: next(MODULAR_FACES.length),
    skin: next(MODULAR_SKIN_TONES.length),
    top: next(MODULAR_TOPS.length),
    topColor: next(MODULAR_CLOTHING_COLORS.length),
    bottom: next(MODULAR_BOTTOMS.length),
    bottomColor: next(MODULAR_BOTTOM_COLORS.length),
    accessory: next(MODULAR_ACCESSORIES.length),
  }
}

export {
  MODULAR_PREFIX,
  decodeModularAvatar,
  encodeModularAvatar,
  isModularAvatarId,
  modularConfigFromPreset,
  normalizeModularAvatar,
  randomModularAvatar,
}
