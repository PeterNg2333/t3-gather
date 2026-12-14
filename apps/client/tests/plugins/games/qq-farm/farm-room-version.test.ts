import { describe, expect, test } from 'vitest'
import { PartitionedRoomService } from '@/kernel/firebase/partitioned-room.service.ts'
import { toPartKey } from '@/shared/data/part-key.dto.ts'
import { farmSync } from '@/plugins/games/qq-farm/farm.sync.ts'
import { partitionFarmTransition } from '@/plugins/games/qq-farm/model/partition-transition.helper.ts'
import { createNewPlayerFarm } from '@/plugins/games/qq-farm/model/state.helper.ts'
import { splitFarmPart } from '@/plugins/games/qq-farm/model/sync.helper.ts'
import type { FarmBoard, FarmPart } from '@/plugins/games/qq-farm/model/sync.dto.ts'
import type { FarmAction } from '@/plugins/games/qq-farm/model/types.ts'
import { createRoomStore } from '@tests/kernel/firebase/room-store.fixture.ts'

const BOARD = 'gameRooms/qq-farm__team-farm__parts'
const alice = toPartKey('alice')

const openFarmRoom = (store: ReturnType<typeof createRoomStore>, schemaVersion: number) =>
  new PartitionedRoomService<FarmBoard, FarmPart>(store.data, {
    gameId: 'qq-farm',
    roomId: 'team-farm',
    spec: { ...farmSync.room, schemaVersion },
    tokens: { issuers: new Map(), manifest: farmSync.tokens },
    player: () => ({ uid: 'alice', displayName: 'Alice', avatar: { presetId: 'default' } }),
    now: () => 10_000,
  })

const seedVersionOneFarm = (store: ReturnType<typeof createRoomStore>) => {
  const { state, balances } = splitFarmPart(createNewPlayerFarm('alice', 'Alice', 0, 1_000))
  const envelope = { gameId: 'qq-farm', roomId: 'team-farm', schemaVersion: 1, updatedAt: 1 }
  store.seed(BOARD, {
    ...envelope,
    revision: 1,
    updatedBy: 'alice',
    syncVersion: 1,
    maxParts: farmSync.room.maxParts,
    partKeys: ['alice'],
    partWriters: 'any-member',
    state: { seats: { alice: 0 }, nextSeat: 1 },
  })
  store.seed(`${BOARD}/parts/alice`, {
    ...envelope,
    revision: 1,
    updatedBy: 'alice',
    partKey: 'alice',
    state,
    balances,
  })
}

const act = (room: PartitionedRoomService<FarmBoard, FarmPart>, action: FarmAction) =>
  room.transact([alice], (view, turn) => partitionFarmTransition(view, action, turn).patch, {
    tokens: [],
  })

describe('Farm room schema version', () => {
  test('Lv55 reads a version 1 save and writes its own part as version 2', async () => {
    const store = createRoomStore()
    seedVersionOneFarm(store)
    await act(openFarmRoom(store, farmSync.room.schemaVersion), {
      type: 'buy-seed',
      cropId: 'radish',
      quantity: 1,
    })
    expect(farmSync.room.schemaVersion).toBe(2)
    expect(store.docs.get(`${BOARD}/parts/alice`)?.schemaVersion).toBe(2)
  })

  test('an older Farm build refuses a Lv55 save and writes nothing', async () => {
    const store = createRoomStore()
    seedVersionOneFarm(store)
    await act(openFarmRoom(store, 2), { type: 'buy-seed', cropId: 'radish', quantity: 1 })
    const commits = store.commits.length
    await expect(
      act(openFarmRoom(store, 1), { type: 'buy-seed', cropId: 'radish', quantity: 1 }),
    ).rejects.toThrow(/newer schema version/)
    expect(store.commits).toHaveLength(commits)
  })
})
