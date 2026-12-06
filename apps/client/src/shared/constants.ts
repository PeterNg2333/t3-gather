const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/
const PLUGIN_ID_PATTERN = /^[a-z][a-z0-9-]{0,63}$/
const DEFAULT_TIME_ZONE = 'Asia/Tokyo'

const ASSET_KEY_PATTERN = /^[a-z0-9][a-z0-9.-]{0,63}$/
const ASSET_FILTER_VALUES = ['smooth', 'pixel'] as const

const FALLBACK_KEY_PREFIX = 'fallback.'
const TILE_SLOTS = ['floor', 'wall', 'portal'] as const
const ALL_FALLBACK_ITEMS = ['manifest', 'tileSize', ...TILE_SLOTS] as const

export {
  ALL_FALLBACK_ITEMS,
  ASSET_FILTER_VALUES,
  ASSET_KEY_PATTERN,
  DEFAULT_TIME_ZONE,
  FALLBACK_KEY_PREFIX,
  HEX_COLOR_PATTERN,
  PLUGIN_ID_PATTERN,
  TILE_SLOTS,
}
