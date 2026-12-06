const SHARED_PATTERNS = {
  hexColor: /^#[0-9a-f]{6}$/,
  pluginId: /^[a-z][a-z0-9-]{0,63}$/,
  assetKey: /^[a-z0-9][a-z0-9.-]{0,63}$/,
} as const

const ASSET_FILTERS = ['smooth', 'pixel'] as const

const AVATAR_PATTERNS = ['none', 'stripes', 'dots', 'check'] as const

const LOBBY_FALLBACK = {
  keyPrefix: 'fallback.',
  tileSlots: ['floor', 'wall', 'portal'],
  allItems: ['manifest', 'tileSize', 'floor', 'wall', 'portal'],
} as const

export { ASSET_FILTERS, AVATAR_PATTERNS, LOBBY_FALLBACK, SHARED_PATTERNS }
