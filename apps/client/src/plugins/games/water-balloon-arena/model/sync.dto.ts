import type { NoChannel, SyncedGameRuntime } from '@/kernel/sdk.ts'

const arenaSync = {
  archetype: 'realtime-action',
  peer: { topology: 'star', maxPeers: 4 },
} as const

type ArenaRuntime = SyncedGameRuntime<NoChannel, typeof arenaSync>

export { arenaSync }
export type { ArenaRuntime }
