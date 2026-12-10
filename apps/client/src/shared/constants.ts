const SHARED_PATTERNS = {
  hexColor: /^#[0-9a-f]{6}$/,
  pluginId: /^[a-z][a-z0-9-]{0,63}$/,
  assetKey: /^[a-z0-9][a-z0-9.-]{0,63}$/,
  roomId: /^[A-Za-z0-9-]{1,64}$/,
  partKey: /^[A-Za-z0-9_-]{1,128}$/,
  tokenId: /^[a-z][a-z0-9-]{0,63}\.[a-z][a-z0-9-]{0,63}$/,
} as const

const ASSET_FILTERS = ['smooth', 'pixel'] as const

const AVATAR_PATTERNS = ['none', 'stripes', 'dots', 'check'] as const

const PROJECTILE_KINDS = ['fire', 'water', 'snow'] as const

const VIEW_ACTIVITY_CONFIG = {
  idleMs: 360_000,
  backgroundReleaseMs: 180_000,
  inputEvents: ['pointerdown', 'pointermove', 'keydown', 'wheel', 'input'],
} as const

const PROJECTILE_RULES = {
  rangeTiles: 8,
  speedTilesPerSec: 10,
  cooldownMs: 350,
  hitRadiusTiles: 0.45,
  frozenMs: 1000,
} as const

const LOBBY_FALLBACK = {
  keyPrefix: 'fallback.',
  tileSlots: ['floor', 'wall', 'portal'],
  allItems: ['manifest', 'tileSize', 'floor', 'wall', 'portal'],
  zoom: 2,
  zoomRange: { min: 0.5, max: 6 },
} as const

const DATA_VALUES = {
  teamConversationId: 'team-general',
  conversationTypes: ['group', 'dm'],
  invitationStatuses: ['pending', 'accepted', 'declined'],
  partWriters: ['owner-only', 'any-member'],
  presenceAreas: ['lobby', 'game'],
  facings: ['up', 'down', 'left', 'right'],
  displayNameMaxLength: 80,
  statusTextMaxLength: 80,
  messageMaxLength: 2000,
} as const

export {
  ASSET_FILTERS,
  AVATAR_PATTERNS,
  DATA_VALUES,
  LOBBY_FALLBACK,
  PROJECTILE_KINDS,
  PROJECTILE_RULES,
  SHARED_PATTERNS,
  VIEW_ACTIVITY_CONFIG,
}
