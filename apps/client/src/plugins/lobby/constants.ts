const LOBBY_CONFIG = {
  pluginId: 'lobby',
  peopleId: 'people',
  width: 32,
  height: 24,
  bubbleMs: 5000,
  locateMs: 8000,
  avatarIds: Array.from({ length: 8 }, (_, index) => `avatar-${index + 1}`),
} as const

export { LOBBY_CONFIG }
