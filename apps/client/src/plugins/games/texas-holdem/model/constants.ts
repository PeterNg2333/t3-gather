const HOLDEM_PLUGIN_ID = 'texas-holdem'
const TABLE_IDS = ['table-1', 'table-2', 'table-3', 'table-4', 'table-5', 'table-6'] as const
const MAX_SEATS = 8
const MIN_PLAYERS = 2
const DECK_SIZE = 52
const BOARD_SIZE = 5
const HOLE_SIZE = 2
const BUY_IN_BIG_BLINDS = { min: 20, max: 100 }
const BLIND_LIMITS = { minBig: 2, maxBig: 10_000 }
const BLIND_PRESETS = [
  { small: 1, big: 2 },
  { small: 5, big: 10 },
  { small: 25, big: 50 },
  { small: 100, big: 200 },
  { small: 500, big: 1000 },
] as const
const TIMING = {
  actionMs: 45_000,
  cryptoMs: 60_000,
  showdownMs: 30_000,
  nextHandMs: 6_000,
}
const TEXT_LIMITS = { tableName: 40, playerName: 40, log: 8 }
const HISTORY_LIMITS = { hands: 20, actions: 120 }
const FARM_ROOM = { gameId: 'qq-farm', roomId: 'team-farm' }
const ROOM_DOC = { separator: '__', schemaVersion: 1 }
const KEY_STORAGE_PREFIX = 'texas-holdem:key:'
const CARD_MEMO_PREFIX = 'texas-holdem:cards:'

const SAFE_PRIME_HEX = [
  'FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD1',
  '29024E088A67CC74020BBEA63B139B22514A08798E3404DD',
  'EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245',
  'E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED',
  'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE65381',
  'FFFFFFFFFFFFFFFF',
].join('')

export {
  BLIND_LIMITS,
  BLIND_PRESETS,
  BOARD_SIZE,
  BUY_IN_BIG_BLINDS,
  CARD_MEMO_PREFIX,
  DECK_SIZE,
  FARM_ROOM,
  HISTORY_LIMITS,
  HOLDEM_PLUGIN_ID,
  HOLE_SIZE,
  KEY_STORAGE_PREFIX,
  MAX_SEATS,
  MIN_PLAYERS,
  ROOM_DOC,
  SAFE_PRIME_HEX,
  TABLE_IDS,
  TEXT_LIMITS,
  TIMING,
}
