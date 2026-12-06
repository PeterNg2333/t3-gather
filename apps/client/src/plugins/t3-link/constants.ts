const T3_LINK_CONFIG = {
  pluginId: 't3-link',
  helperOrigin: 'http://127.0.0.1:17879',
  pollMs: 15_000,
  timeoutMs: 7000,
  staleMs: 30_000,
  futureSkewMs: 5000,
  preferencePrefix: 't3-gather:t3-link:',
} as const

export { T3_LINK_CONFIG }
