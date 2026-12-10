const emulatorPort = (configured: string | undefined, fallback: number): number => {
  const port = Number(configured)
  return configured && Number.isInteger(port) && port > 0 && port <= 65535 ? port : fallback
}

const FIREBASE_EMULATOR = {
  host: '127.0.0.1',
  ports: {
    auth: emulatorPort(import.meta.env?.VITE_FIREBASE_AUTH_EMULATOR_PORT, 9099),
    firestore: emulatorPort(import.meta.env?.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT, 8080),
    database: emulatorPort(import.meta.env?.VITE_FIREBASE_DATABASE_EMULATOR_PORT, 9000),
  },
} as const

const DEMO_PROJECT = {
  projectId: 'demo-t3-gather',
  apiKey: 'demo-api-key',
  authDomain: 'demo-t3-gather.firebaseapp.com',
  databaseURL: 'https://demo-t3-gather-default-rtdb.firebaseio.com',
} as const

const FIREBASE_ENV_FLAGS = {
  emulatorsOff: 'false',
} as const

const RTDB_PATHS = {
  status: 'status',
  pos: 'pos',
  fx: 'fx',
  skillFx: 'skillFx',
  skillEffects: 'skillEffects',
  skillVisuals: 'skillVisuals',
  aifx: 'aifx',
  aifxBody: 'aifxBody',
  aifxQuota: 'aifxQuota',
  interactions: 'interactions',
  relay: 'relay',
  live: 'live',
  connected: '.info/connected',
  serverTimeOffset: '.info/serverTimeOffset',
} as const

const PRESENCE_SYNC = {
  positionIntervalMs: 200,
  stopTimeoutMs: 2000,
  projectileStaleMs: 3000,
  projectilePrecision: 100,
  effectStaleMs: 12_000,
} as const

const GOOGLE_SIGN_IN = {
  prompt: 'select_account',
} as const

const GAME_ROOMS = {
  idSeparator: '__',
  schemaVersion: 1,
  maxAttempts: 5,
  maxTurnKeys: 4,
  maxPartStateKeys: 64,
  maxPartChars: 65_536,
} as const

const SESSION_DEFAULTS = {
  name: 'Teammate',
  avatar: { presetId: 'default' },
} as const

const FIRESTORE_ERRORS = {
  permissionDenied: 'permission-denied',
} as const

export {
  DEMO_PROJECT,
  FIREBASE_EMULATOR,
  FIREBASE_ENV_FLAGS,
  FIRESTORE_ERRORS,
  GAME_ROOMS,
  GOOGLE_SIGN_IN,
  PRESENCE_SYNC,
  RTDB_PATHS,
  SESSION_DEFAULTS,
}
