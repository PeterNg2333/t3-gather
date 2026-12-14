import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { FirestoreAdapter } from '@/kernel/firebase/firestore.adapter.ts'
import { SERVER_TIME } from '@/kernel/ports/data.port.ts'
import type { DataPort, GameRoom, User } from '@/kernel/sdk.ts'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { computeReadyAt, evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { animalTimings } from '@/plugins/games/qq-farm/model/pasture.helper.ts'
import { fishGrowMs } from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { rollsDogCatch } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import type { FarmAction, FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'
import { createTestClient, signInTestUser } from '@tests/kernel/firebase/emulator.helper.ts'

import { seedRoom } from './farm-security.fixture.ts'
import legacyJson from './legacy-v1.fixture.json?raw'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { maxedRoom } from './farm-capacity.fixture.ts'

type TestClient = ReturnType<typeof createTestClient>
interface Player {
  client: TestClient
  data: DataPort
  user: User
}

const players: Record<string, Player> = {}

beforeAll(async () => {
  for (const name of ['alice', 'bob', 'carol', 'mallory'] as const) {
    const client = createTestClient(`farm-rules-${name}`)
    const uid = await signInTestUser(client, name)
    const { firestore } = await client.connectData()
    const user = { uid, displayName: name, avatar: { presetId: 'default' } }
    const data = new FirestoreAdapter(firestore, { player: () => user, now: () => Date.now() })
    players[name] = { client, data, user }
  }
})

afterAll(() => Promise.all(Object.values(players).map(({ client }) => client.dispose())))

const createRoom = () => {
  const roomId = `rules-${crypto.randomUUID()}`
  const rooms = Object.fromEntries(
    Object.entries(players).map(([name, player]) => [
      name,
      player.data.openGameRoom<FarmRoomState>('qq-farm', roomId),
    ]),
  ) as Record<string, GameRoom<FarmRoomState>>
  const ref = { collection: 'gameRooms', id: `qq-farm__${roomId}` } as const
  return {
    rooms,
    ref,
    turn: (name: string, action: FarmAction) =>
      rooms[name]
        .transact((state, turn) => changeFarm(state, action, turn))
        .catch((error: Error) => {
          error.message = `${name}: ${action.type}: ${error.message}`
          throw error
        }),
    read: async () =>
      (await players.alice.data.transact((transaction) => transaction.get(ref)))!
        .state as unknown as FarmRoomState,
  }
}

describe('Farm writes follow basic structural and allowlist Firestore Rules', () => {
  test('frozen v1 cow, cat and in-flight cream migrate through real transactions without rewriting Bob', async () => {
    const room = createRoom()
    const frozen = normalizeRoomState(JSON.parse(legacyJson))
    const alice = frozen.players.alice
    const bob = frozen.players.bob
    alice.uid = players.alice.user.uid
    bob.uid = players.bob.user.uid
    const legacy = { schemaVersion: 1 as const, players: { [alice.uid]: alice, [bob.uid]: bob } }
    const originalBob = structuredClone(bob)
    await seedRoom(room, legacy)
    await room.turn('alice', { type: 'join' })
    let saved = await room.read()
    const migrated = saved.players[alice.uid].production!
    expect(migrated).toMatchObject({ cow: true, cat: true, milk: 5, fodder: 40, job: null })
    expect(migrated.animals).toHaveLength(1)
    expect(migrated.animals![0]).toMatchObject({ species: 'cow', enclosure: 'pen' })
    expect(migrated.machines).toEqual([{ slot: 0, recipeId: 'cream', readyAt: 1700000600000 }])
    expect(saved.players[bob.uid]).toEqual(originalBob)
    await room.turn('alice', { type: 'collect-product' })
    saved = await room.read()
    expect(saved.players[alice.uid].production!.products.cream).toBe(3)
    expect(saved.players[alice.uid].production!.milk).toBe(5)
    expect(saved.players[bob.uid]).toEqual(originalBob)
    await expect(room.turn('alice', { type: 'collect-product' })).rejects.toThrow(/ready/)
  })

  test('the full 50-player expanded save persists and accepts a rules-enforced acting-player write', async () => {
    const room = createRoom()
    const full = maxedRoom()
    const [firstKey] = Object.keys(full.players)
    const first = full.players[firstKey]
    delete full.players[firstKey]
    first.uid = players.alice.user.uid
    full.players[first.uid] = first
    await seedRoom(room, full)
    const siblingKey = Object.keys(full.players).find((uid) => uid !== first.uid)!
    const sibling = structuredClone(full.players[siblingKey])
    await room.turn('alice', { type: 'join' })
    const saved = await room.read()
    expect(Object.keys(saved.players)).toHaveLength(50)
    expect(saved.players[first.uid].production!.animals).toHaveLength(20)
    expect(saved.players[first.uid].production!.machines).toHaveLength(6)
    expect(saved.players[first.uid].production!.pondSlots).toHaveLength(6)
    expect(saved.players[siblingKey]).toEqual(sibling)
  })

  test('a delayed exit preserves unseen visits and stale exits cannot roll back the summary cursor', async () => {
    const room = createRoom()
    await room.turn('alice', { type: 'join' })
    const state = await room.read()
    const leftAt = Date.now() - 120_000
    state.players[players.alice.user.uid].social = {
      visits: 2,
      seenVisits: 0,
      lastSeenAt: leftAt - 60_000,
    }
    await seedRoom(room, state)
    const exit = { type: 'leave-farm', leftAt, seenVisits: 1 } as const
    await room.turn('alice', exit)
    expect((await room.read()).players[players.alice.user.uid].social).toEqual({
      visits: 2,
      seenVisits: 1,
      lastSeenAt: leftAt,
    })
    await room.turn('alice', { type: 'enter-farm' })
    const entered = (await room.read()).players[players.alice.user.uid].social
    await room.turn('alice', exit)
    expect((await room.read()).players[players.alice.user.uid].social).toEqual(entered)
  })

  test('an older save initializes only the acting player missing crop counters to zero', async () => {
    const room = createRoom()
    let state = changeFarm(null, { type: 'join' }, { player: players.alice.user, now: Date.now() })
    state = changeFarm(state, { type: 'join' }, { player: players.bob.user, now: Date.now() })
    for (const name of ['alice', 'bob']) {
      Reflect.deleteProperty(state.players[players[name].user.uid].seeds, 'lavender')
      Reflect.deleteProperty(state.players[players[name].user.uid].barn, 'lavender')
    }
    await seedRoom(room, state)
    await room.turn('alice', { type: 'join' })
    let saved = await room.read()
    expect(saved.players[players.alice.user.uid].seeds.lavender).toBe(0)
    expect(saved.players[players.bob.user.uid].seeds.lavender).toBeUndefined()
    await room.turn('bob', { type: 'join' })
    saved = await room.read()
    expect(saved.players[players.bob.user.uid].barn.lavender).toBe(0)
  })

  test('legacy farms with production, social state, full logs, corn, and 2-season tomato can harvest cleanly', async () => {
    const room = createRoom()
    const now = Date.now()
    await room.turn('alice', { type: 'join' })
    await room.turn('alice', { type: 'enter-farm' })
    const state = await room.read()
    const alice = state.players[players.alice.user.uid]
    alice.level = 4
    alice.coins = 2000
    Reflect.deleteProperty(alice.seeds, 'lavender')
    Reflect.deleteProperty(alice.barn, 'lavender')
    alice.log = Array.from({ length: 20 }, (_, index) => ({
      id: `log-${index}`,
      kind: 'harvest',
      at: now - index * 1000,
      actorUid: players.alice.user.uid,
      actorName: 'alice',
      message: `Older entry ${index}`,
    }))
    Object.assign(alice.plots[0], {
      cropId: 'corn',
      season: 1,
      plantedAt: now - 3_600_000,
      withered: false,
    })
    Object.assign(alice.plots[3], {
      cropId: 'tomato',
      season: 1,
      plantedAt: now - 3_600_000,
      withered: false,
    })
    await seedRoom(room, state)
    await room.turn('alice', { type: 'adopt-animal', animal: 'cow' })
    await room.turn('alice', { type: 'feed-cow' })
    await room.turn('alice', { type: 'harvest', plotIndex: 0 })
    await room.turn('alice', { type: 'harvest', plotIndex: 3 })
    const saved = await room.read()
    expect(saved.players[players.alice.user.uid].plots[0].withered).toBe(true)
    expect(saved.players[players.alice.user.uid].plots[3].cropId).toBe('tomato')
    expect(saved.players[players.alice.user.uid].plots[3].season).toBe(2)
    expect(saved.players[players.alice.user.uid].barn.corn).toBeGreaterThan(0)
    expect(saved.players[players.alice.user.uid].barn.tomato).toBeGreaterThan(0)
  })

  test('the first fishing action can initialize production without adopting an animal', async () => {
    const room = createRoom()
    await room.turn('alice', { type: 'join' })
    await room.turn('alice', { type: 'fish' })
    const state = await room.read()
    expect(state.players[players.alice.user.uid].production!.fish.carp).toBe(0)
    expect(state.players[players.alice.user.uid].production!.pondSlots).toHaveLength(1)
  })

  test('planting, fertilizer and cross-player stealing fit the Rules limit in a full 50-player room', async () => {
    const room = createRoom()
    const users = [
      players.alice.user,
      players.bob.user,
      ...Array.from({ length: 48 }, (_, index) => ({
        uid: `guest-${index}`,
        displayName: `Guest ${index}`,
        avatar: { presetId: 'default' },
      })),
    ]
    let state: FarmRoomState | null = null
    for (const user of users)
      state = changeFarm(state, { type: 'join' }, { player: user, now: Date.now() })
    state!.players[players.alice.user.uid].vouchers = 100
    state!.players[players.alice.user.uid].plots[17].unlocked = true
    await seedRoom(room, state!)
    await room.turn('alice', { type: 'plant', plotIndex: 0, cropId: 'radish' })
    await room.turn('alice', { type: 'buy-item', itemId: 'fertilizer-instant', quantity: 1 })
    await room.turn('alice', { type: 'fertilize', plotIndex: 0, kind: 'instant' })
    await room.turn('bob', { type: 'steal', ownerId: players.alice.user.uid, plotIndex: 0 })
    await room.turn('alice', { type: 'harvest', plotIndex: 0 })
    await room.turn('alice', { type: 'plant', plotIndex: 17, cropId: 'radish' })
    await room.turn('alice', { type: 'fertilize', plotIndex: 17, kind: 'normal' })
    state = await room.read()
    const fertilized = state.players[players.alice.user.uid].plots[17]
    fertilized.plantedAt -= Math.max(0, computeReadyAt(fertilized) - Date.now() + 1000)
    await seedRoom(room, state)
    await room.turn('alice', { type: 'harvest', plotIndex: 17 })
    expect(Object.keys((await room.read()).players)).toHaveLength(50)
  })

  test('production, fishing and visit summaries persist through enforced transactions', async () => {
    const room = createRoom()
    await room.turn('alice', { type: 'join' })
    await room.turn('bob', { type: 'join' })
    await room.turn('alice', { type: 'enter-farm' })
    await room.turn('bob', { type: 'visit-farm', ownerId: players.alice.user.uid })
    let state = await room.read()
    expect(state.players[players.alice.user.uid].social?.visits).toBe(1)
    await room.turn('alice', {
      type: 'leave-farm',
      leftAt: Date.now(),
      seenVisits: state.players[players.alice.user.uid].social!.visits,
    })
    state = await room.read()
    state.players[players.alice.user.uid].level = 8
    state.players[players.alice.user.uid].coins = 30000
    await seedRoom(room, state)
    await room.turn('alice', { type: 'adopt-animal', animal: 'cow' })
    await room.turn('alice', { type: 'adopt-animal', animal: 'cat' })
    await room.turn('alice', { type: 'feed-cow' })
    await room.turn('alice', { type: 'pet-cat' })
    state = await room.read()
    const pasture = state.players[players.alice.user.uid].production!
    const cow = animalTimings(pasture.animals![0])
    pasture.milkReadyAt = Date.now() - 1000
    pasture.animals![0].placedAt = Date.now() - cow.growMs - cow.cycleMs
    pasture.troughUpdatedAt = Date.now() - cow.cycleMs - 1000
    await seedRoom(room, state)
    await room.turn('alice', { type: 'collect-milk' })
    state = await room.read()
    expect(state.players[players.alice.user.uid].production!.milk).toBe(2)
    state.players[players.alice.user.uid].production!.milk = 2
    await seedRoom(room, state)
    await room.turn('alice', { type: 'upgrade-workshop' })
    await room.turn('alice', { type: 'start-processing', recipeId: 'cream' })
    state = await room.read()
    expect(state.players[players.alice.user.uid].production!.milk).toBe(0)
    state.players[players.alice.user.uid].production!.machines![0].readyAt = Date.now() - 1000
    await seedRoom(room, state)
    await room.turn('alice', { type: 'collect-product' })
    await room.turn('alice', { type: 'sell-product', productId: 'cream' })
    await room.turn('alice', { type: 'fish' })
    state = await room.read()
    const fry = state.players[players.alice.user.uid].production!.pondSlots![0]
    fry.placedAt = Date.now() - fishGrowMs(fry) - 1
    await seedRoom(room, state)
    await room.turn('alice', { type: 'fish' })
    await room.turn('alice', { type: 'buy-decoration', decorationId: 'windmill' })
    state = await room.read()
    expect(state.players[players.alice.user.uid].production!.fishBook).toBeGreaterThan(0)
    expect(state.players[players.alice.user.uid].production!.decorations).toEqual(['windmill'])
    expect(state.players[players.bob.user.uid].coins).toBe(500)
  })

  test('real reducer writes can join, plant, fertilize, harvest and sell without backend functions', async () => {
    const room = createRoom()
    await room.turn('alice', { type: 'join' })
    await room.turn('bob', { type: 'join' })
    await room.turn('alice', { type: 'buy-seed', cropId: 'radish', quantity: 2 })
    await room.turn('alice', { type: 'plant', plotIndex: 0, cropId: 'radish' })
    await room.turn('alice', { type: 'buy-item', itemId: 'fertilizer-instant', quantity: 1 })
    await room.turn('alice', { type: 'fertilize', plotIndex: 0, kind: 'instant' })
    await room.turn('alice', { type: 'harvest', plotIndex: 0 })
    await room.turn('alice', { type: 'sell-all' })
    const state = await room.read()
    expect(state.players[players.alice.user.uid].plots[0].withered).toBe(true)
    expect(state.players[players.bob.user.uid].coins).toBe(500)
    await expect(room.turn('mallory', { type: 'join' })).rejects.toMatchObject({
      code: 'permission-denied',
    })
  })

  test('partial barn sales write through the real rules and reject oversized quantities', async () => {
    const room = createRoom()
    await room.turn('alice', { type: 'join' })
    await room.turn('bob', { type: 'join' })
    let state = await room.read()
    const uid = players.alice.user.uid
    state.players[uid].barn.radish = 20
    const coins = state.players[uid].coins
    await seedRoom(room, state)
    await room.turn('alice', { type: 'sell-crop', cropId: 'radish', quantity: 7 })
    state = await room.read()
    expect(state.players[uid].barn.radish).toBe(13)
    const afterPartial = state.players[uid].coins
    expect(afterPartial).toBeGreaterThan(coins)
    await expect(
      room.turn('alice', { type: 'sell-crop', cropId: 'radish', quantity: 14 }),
    ).rejects.toThrow(/Choose 1 to 13/)
    state = await room.read()
    expect(state.players[uid].barn.radish).toBe(13)
    expect(state.players[uid].coins).toBe(afterPartial)
    await room.turn('alice', { type: 'sell-crop', cropId: 'radish' })
    state = await room.read()
    expect(state.players[uid].barn.radish).toBe(0)
    expect(state.players[players.bob.user.uid].coins).toBe(500)
  })

  test('social stealing, dog penalties and care remain atomic across players', async () => {
    const room = createRoom()
    const now = Date.now()
    let state: FarmRoomState | null = null
    for (const name of ['alice', 'bob', 'carol'])
      state = changeFarm(
        state,
        { type: 'join' },
        { player: players[name].user, now: now - 3_600_000 },
      )
    state = changeFarm(
      state,
      { type: 'plant', plotIndex: 0, cropId: 'radish' },
      { player: players.alice.user, now: now - 1_900_000 },
    )
    const alice = state.players[players.alice.user.uid]
    alice.dog = { breed: 'shiba', fedUntil: now + 43_200_000 }
    while (
      !rollsDogCatch(players.alice.user.uid, players.bob.user.uid, alice.plots[0], alice.dog, now)
    )
      alice.plots[0].plantedAt -= 1
    await seedRoom(room, state)
    await room.rooms.bob.transact((current, turn) =>
      changeFarm(
        current,
        { type: 'steal', ownerId: players.alice.user.uid, plotIndex: 0 },
        { ...turn, now },
      ),
    )
    let saved = await room.read()
    expect(saved.players[players.alice.user.uid].coins).toBe(
      alice.coins + CROP_CATALOG.radish.sellPrice,
    )
    expect(saved.players[players.bob.user.uid].coins).toBe(500 - CROP_CATALOG.radish.sellPrice)
    saved.players[players.alice.user.uid].dog.fedUntil = 0
    const growing = saved.players[players.alice.user.uid].plots[1]
    Object.assign(growing, { cropId: 'radish', season: 1, plantedAt: now - 100_000 })
    while (!evaluatePlot(growing, now).dry) growing.plantedAt -= 1
    await seedRoom(room, saved)
    await room.turn('carol', { type: 'water', ownerId: players.alice.user.uid, plotIndex: 1 })
    await room.turn('carol', {
      type: 'sabotage-weed',
      ownerId: players.alice.user.uid,
      plotIndex: 1,
    })
    saved = await room.read()
    expect(saved.players[players.alice.user.uid].plots[1].wateredAt).toBeGreaterThan(0)
    expect(saved.players[players.carol.user.uid].dailyHelps.count).toBe(1)
  })

  test('valid time batches settle once across repeated dispatches', async () => {
    const room = createRoom()
    const now = Date.now()
    const state = changeFarm(
      null,
      { type: 'join' },
      { player: players.alice.user, now: now - 120_000 },
    )
    await seedRoom(room, state)
    const action = {
      type: 't3-heartbeat',
      intervals: [{ activeSince: now - 120_000, observedAt: now }],
    } as const
    await room.turn('alice', action)
    expect((await room.read()).players[players.alice.user.uid].vouchers).toBe(53)
    await room.turn('alice', action)
    expect((await room.read()).players[players.alice.user.uid].vouchers).toBe(53)
  })

  test('rejects deleting another player, forged actor uid, or unknown top-level room fields', async () => {
    const room = createRoom()
    await room.turn('alice', { type: 'join' })
    await room.turn('bob', { type: 'join' })

    await expect(
      room.rooms.alice.transact((current) => {
        const forged = structuredClone(current!)
        delete forged.players[players.bob.user.uid]
        return forged
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' })

    await expect(
      room.rooms.alice.transact((current) => {
        const forged = structuredClone(current!)
        forged.players[players.alice.user.uid].uid = players.bob.user.uid
        return forged
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' })

    await expect(
      room.rooms.alice.transact((current) => {
        const forged = structuredClone(current!) as FarmRoomState & { extra?: boolean }
        forged.extra = true
        return forged
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' })

    await expect(
      players.alice.data.set(room.ref, {
        gameId: 'qq-farm',
        roomId: room.ref.id.slice('qq-farm__'.length),
        schemaVersion: 1,
        revision: 1,
        updatedAt: SERVER_TIME,
        updatedBy: players.alice.user.uid,
        state: { schemaVersion: 1, players: {} },
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
  })
})
