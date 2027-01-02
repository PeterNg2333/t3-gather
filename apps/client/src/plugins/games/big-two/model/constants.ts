const BIG_TWO_PLUGIN_ID = 'big-two'
const TABLE_IDS = ['table-1', 'table-2', 'table-3', 'table-4', 'table-5', 'table-6'] as const
const MAX_SEATS = 4
const MIN_SEATS = 2
const HAND_SIZE = 13
const DECK_SIZE = 52
const POINT_LIMITS = { min: 1, max: 10_000 } as const
const POINT_PRESETS = [1, 5, 10, 50, 100, 1_000, 5_000, 10_000] as const
const DEFAULT_POINT_VALUE = 10
const BUY_IN_MULTIPLIER = { min: 1, max: 10 } as const
const TIMING = {
  turnMs: 30_000,
  cryptoTurnMs: 60_000,
  graceMs: 10_000,
  reconnectMs: 120_000,
  resultsMs: 6_000,
  pollMs: 1_000,
} as const
const POPUP_MS = { combo: 1_400, lastCard: 2_400, redeal: 5_000 } as const
const WEAK_HAND = {
  name: '雙公無煙Dee',
  bannedRanks: ['A', '2'],
  faceRanks: ['J', 'Q', 'K'],
  maxFaces: 2,
  maxRedeals: 5,
} as const
const TEXT_LIMITS = { tableName: 40, playerName: 40, log: 20, history: 20, plays: 240 } as const
const FARM_ROOM = { gameId: 'qq-farm', roomId: 'team-farm' } as const
const ROOM_DOC = { separator: '__', schemaVersion: 1 } as const
const KEY_STORAGE_PREFIX = 'big-two:key:'
const SAFE_PRIME_HEX = [
  'FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD1',
  '29024E088A67CC74020BBEA63B139B22514A08798E3404DD',
  'EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245',
  'E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED',
  'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE65381',
  'FFFFFFFFFFFFFFFF',
].join('')

const DEFAULT_OPTIONS = {
  straightOrder: 'aceHigh',
  flushCompare: 'rankFirst',
  firstLead: 'winnerLeads',
  passLocksRound: false,
  lastCardMode: 'off',
  noFinishOnSpade2: false,
  dragonWins: false,
  chaoTable: 'standard',
  twosLeftDouble: false,
  bigHandLeftDouble: false,
  finishBonus: false,
  maxMultiplier: 8,
  settlement: 'winnerTakes',
  direction: 'ccw',
} as const

export {
  BIG_TWO_PLUGIN_ID,
  BUY_IN_MULTIPLIER,
  DECK_SIZE,
  DEFAULT_OPTIONS,
  DEFAULT_POINT_VALUE,
  FARM_ROOM,
  HAND_SIZE,
  KEY_STORAGE_PREFIX,
  MAX_SEATS,
  MIN_SEATS,
  POINT_LIMITS,
  POINT_PRESETS,
  POPUP_MS,
  ROOM_DOC,
  SAFE_PRIME_HEX,
  TABLE_IDS,
  TEXT_LIMITS,
  TIMING,
  WEAK_HAND,
}
