import { SHARED_PATTERNS } from '@/shared/constants.ts'

const KERNEL_HOST_CONFIG = {
  defaultSkinId: 'default',
  roomIdPattern: SHARED_PATTERNS.roomId,
  ownedEvents: new Set<string>(['ui:toast', 'skin:changed', 'game:launch', 'game:exit']),
} as const

const FEED_SYNC = {
  hiddenGraceMs: 60_000,
} as const

const PEER_CONFIG = {
  sessionIdPattern: /^[A-Za-z0-9-][A-Za-z0-9~-]{0,99}$/,
  maxMembers: 8,
  dataLabel: 'peer',
  signalSuffix: 'sig',
  relaySuffix: 'net',
  gatherTimeoutMs: 2200,
  maxSealedChars: 12_000,
  maxBufferedBytes: 8192,
  sendWindow: 8,
  broadcastWindow: 1,
} as const

const LIVE_CONFIG = {
  channelIdPattern: /^[a-z][a-z0-9-]{0,31}$/,
  globalRoomId: '-global',
  maxChars: 1024,
  serverIntervalMs: 100,
  clientIntervalMs: 125,
} as const

const GAME_ROOMS = {
  idSeparator: '__',
  schemaVersion: 1,
  maxAttempts: 12,
  retryBaseDelayMs: 20,
  retryMaxDelayMs: 320,
  busyErrorCode: 'room-busy',
  maxTurnKeys: 4,
  maxPartStateKeys: 64,
  maxPartChars: 65_536,
  maxParts: 50,
  maxTokenReads: 4,
  maxTokens: 8,
  maxTokenReasonChars: 160,
  syncVersion: 1,
  boardSuffix: '__parts',
  directoryLimit: 100,
} as const

export { FEED_SYNC, GAME_ROOMS, KERNEL_HOST_CONFIG, LIVE_CONFIG, PEER_CONFIG }
