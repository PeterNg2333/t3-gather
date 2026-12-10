const BUDGET_PROBE = {
  firestoreGlobal: 't3BudgetFirestore',
  probeFile: 'e2e/budget/probe/firestore.probe.ts',
} as const

const BUDGET_RUN = {
  crowdSizes: [3, 10],
  settleQuietMs: 3_000,
  settleMaxMs: 45_000,
  idleMs: 60_000,
  outputDir: '.state/budget',
} as const

const BUDGET_FARM = {
  foreignActions: 10,
  actionGapMs: 400,
  firstCoins: 5_000,
} as const

const BUDGET_ARENA = {
  matchMs: 20_000,
  moveGapMs: 250,
  connectMs: 25_000,
} as const

const BUDGET_EMULATOR = {
  projectId: 'demo-t3-gather',
  namespace: 'demo-t3-gather-default-rtdb',
  firestoreHost: '127.0.0.1:8080',
  databaseHost: '127.0.0.1:9000',
  adminHeaders: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
} as const

export { BUDGET_ARENA, BUDGET_EMULATOR, BUDGET_FARM, BUDGET_PROBE, BUDGET_RUN }
