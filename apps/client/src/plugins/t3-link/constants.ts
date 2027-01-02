const T3_LINK_CONFIG = {
  pluginId: 't3-link',
  agentDirectorySlotId: 't3-agents',
  helperOrigin: 'http://127.0.0.1:17879',
  pollMs: 30_000,
  timeoutMs: 7000,
  staleMs: 90_000,
  futureSkewMs: 5000,
  preferencePrefix: 't3-gather:t3-link:',
} as const

const AGENT_DIRECTORY_CONFIG = {
  gameId: 't3-agent-directory',
  roomId: 'lobby',
  parentDocId: 't3-agent-directory__lobby__parts',
  schemaVersion: 1,
  maxCards: 50,
  pairingPrefix: 't3p1:',
  fingerprintDomain: 't3-agent-device-v1',
  fingerprintHexChars: 32,
  shortFingerprintChars: 9,
  minPayloadLength: 40,
  maxPayloadLength: 2048,
  maxNameLength: 48,
  maxUrlLength: 256,
  rawKeyBytes: 32,
  copiedResetMs: 2500,
} as const

const AGENT_CAPABILITIES = ['ask-readonly', 'supervised-edit', 'ui-pr-worker'] as const

const AGENT_ALLOWED_PAIRING_KEYS: ReadonlySet<string> = new Set([
  'v',
  'role',
  'uid',
  'deviceId',
  'name',
  'signPub',
  'kxPub',
  'capabilities',
  'relayUrl',
  'rtdbUrl',
])

const AGENT_DIRECTORY_PATTERNS = {
  b64Url: /^[A-Za-z0-9_-]+$/,
  uid: /^[A-Za-z0-9_-]{1,128}$/,
  deviceId: /^[A-Za-z0-9_-]{1,64}$/,
  forbiddenSecret:
    /(#shared-agent|secret=|token=|ghp_|github_pat_|GOCSPX-|AIza|BEGIN [A-Z ]*PRIVATE KEY)/i,
  aliasStrip: /[^a-z0-9_-]+/g,
  edgeDash: /^-+|-+$/g,
} as const

const AGENT_CAPABILITY_LABELS: Readonly<Record<(typeof AGENT_CAPABILITIES)[number], string>> = {
  'ask-readonly': 'Read-only Q&A',
  'supervised-edit': 'Supervised Edit',
  'ui-pr-worker': 'UI Draft PR',
}

const AGENT_PANEL_CLASSES = {
  section: 'flex h-full min-h-0 flex-col gap-3 overflow-y-auto bg-(--surface) p-4 text-(--text)',
  card: 'flex flex-col gap-2 rounded-xl border border-white/10 bg-white/5 p-3',
  input: 'w-full rounded-lg border border-white/15 bg-black/25 px-2.5 py-1.5 text-xs text-(--text)',
  primaryButton:
    'rounded-lg bg-(--accent) px-3 py-1.5 text-xs font-medium text-slate-950 disabled:opacity-50',
  secondaryButton: 'rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium disabled:opacity-50',
  badge: 'rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-medium',
  statusBanner: 'rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs',
  errorBanner: 'rounded-lg bg-red-500/15 px-2.5 py-1.5 text-xs text-red-200',
} as const

export {
  AGENT_ALLOWED_PAIRING_KEYS,
  AGENT_CAPABILITIES,
  AGENT_CAPABILITY_LABELS,
  AGENT_DIRECTORY_CONFIG,
  AGENT_DIRECTORY_PATTERNS,
  AGENT_PANEL_CLASSES,
  T3_LINK_CONFIG,
}
