import { expect } from 'vitest'
import type { Dispose, GameRoom, User } from '@/kernel/sdk.ts'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import type { FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'

const alice: User = { uid: 'alice', displayName: 'Alice', avatar: { presetId: 'default' } }
const bob: User = { uid: 'bob', displayName: 'Bob', avatar: { presetId: 'default' } }
const carol: User = { uid: 'carol', displayName: 'Carol', avatar: { presetId: 'default' } }

const BASE_TIME = 1_700_000_000_000

const createFakeRoom = (): GameRoom<FarmRoomState> & { read(): FarmRoomState | null } => {
  let state: FarmRoomState | null = null
  const listeners = new Set<(next: FarmRoomState | null) => void>()

  return {
    read: () => state,
    subscribe(receive): Dispose {
      listeners.add(receive)
      receive(state)
      return () => {
        listeners.delete(receive)
      }
    },
    async transact(change): Promise<void> {
      const retryDraft = change(state, { player: alice, now: BASE_TIME })
      const finalDraft = change(state, { player: alice, now: BASE_TIME })
      expect(retryDraft).toEqual(finalDraft)
      state = finalDraft
      listeners.forEach((listener) => listener(state))
    },
  }
}

const seedRoomWithPlayers = (...users: User[]): FarmRoomState => {
  let state: FarmRoomState | null = null
  for (const user of users) {
    state = changeFarm(state, { type: 'join' }, { player: user, now: BASE_TIME })
  }
  return state!
}

export { alice, bob, carol, BASE_TIME, createFakeRoom, seedRoomWithPlayers }
