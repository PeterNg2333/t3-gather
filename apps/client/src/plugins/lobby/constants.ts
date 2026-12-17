import { AVATAR_PRESET_IDS } from '@/shared/lobby/avatar-presets.catalog.ts'
import { LANDSCAPE } from './landscape.catalog.ts'

const LOBBY_CONFIG = {
  pluginId: 'lobby',
  peopleId: 'people',
  ...LANDSCAPE,
  bubbleMs: 5000,
  locateMs: 8000,
  riverFloorKey: 'floor-river',
  riverWetDurationMs: 3000,
  farmPresenceOrigin: { x: 11, y: 17 },
  avatarIds: AVATAR_PRESET_IDS,
} as const

export { LOBBY_CONFIG }
