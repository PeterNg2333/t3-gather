const T3_LINK_CONFIG = {
  pluginId: 't3-link',
  sharedAgentSlotId: 'shared-agent',
  helperOrigin: 'http://127.0.0.1:17879',
  pollMs: 30_000,
  timeoutMs: 7000,
  staleMs: 90_000,
  futureSkewMs: 5000,
  preferencePrefix: 't3-gather:t3-link:',
} as const

const SHARED_AGENT_CONFIG = {
  channelPrefix: 'shared-agent',
  hashPrefix: '#shared-agent?',
  authHashPrefix: '#shared-agent-auth?',
  storagePrefix: 't3-gather:shared-agent:',
  maxQuestionChars: 1800,
  maxMessages: 80,
  helperCheckTimeoutMs: 5000,
  askTimeoutMs: 125_000,
  requestWindowMs: 120_000,
  maxDecryptFailures: 5,
  failureWindowMs: 60_000,
  bridgePortMin: 1024,
  bridgePortMax: 65_535,
} as const

export { SHARED_AGENT_CONFIG, T3_LINK_CONFIG }
