import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { FirestoreAdapter } from '@/kernel/firebase/firestore.adapter.ts'
import { SERVER_TIME } from '@/kernel/ports/data.port.ts'
import type { DataPort, GameRoom, User } from '@/kernel/sdk.ts'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { rollsDogCatch } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import type { FarmAction, FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'
import { createTestClient, signInTestUser } from '@tests/kernel/firebase/emulator.helper.ts'

import { seedRoom } from './farm-security.fixture.ts'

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

describe('Farm writes are checked by Firestore Rules', () => {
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
    await room.turn('alice', { type: 'buy-item', itemId: 'fertilizer-instant', quantity: 1 })
    await room.turn('alice', { type: 'fertilize', plotIndex: 17, kind: 'instant' })
    await room.turn('alice', { type: 'harvest', plotIndex: 17 })
    expect(Object.keys((await room.read()).players)).toHaveLength(50)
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
    expect(saved.players[players.alice.user.uid].coins).toBe(alice.coins + 25)
    expect(saved.players[players.bob.user.uid].coins).toBe(475)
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

  test('valid time batches settle once, cannot reset the cap, and cannot mint unearned vouchers', async () => {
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
    await expect(
      room.rooms.alice.transact((current) => {
        const forged = structuredClone(current!)
        forged.players[players.alice.user.uid].vouchers += 1000
        return forged
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(
      room.rooms.alice.transact((current) => {
        const forged = structuredClone(current!)
        forged.players[players.alice.user.uid].t3Time.dailyEarned = 0
        return forged
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
  })

  test.each([
    [
      'negative vouchers',
      (state: FarmRoomState, uid: string) => {
        state.players[uid].vouchers = -1000
      },
    ],
    [
      'infinite dog protection',
      (state: FarmRoomState, uid: string) => {
        state.players[uid].dog.fedUntil = Infinity
      },
    ],
    [
      'unbounded dog protection',
      (state: FarmRoomState, uid: string) => {
        state.lastAction!.type = 'adopt-dog'
        state.players[uid].dog = { breed: 'shiba', fedUntil: Date.now() + 365 * 86_400_000 }
      },
    ],
    [
      'unpaid growth reduction',
      (state: FarmRoomState, uid: string) => {
        state.lastAction = { type: 'fertilize', ownerId: uid, plotIndex: 0 }
        state.players[uid].plots[0].reducedMs = 999999
      },
    ],
    [
      'a second changed plot',
      (state: FarmRoomState, uid: string) => {
        state.lastAction = { type: 'fertilize', ownerId: uid, plotIndex: 0 }
        state.players[uid].plots[1].soil = 'gold'
      },
    ],
    [
      'deleting another player',
      (state: FarmRoomState) => {
        delete state.players[players.bob.user.uid]
      },
    ],
    [
      'editing another player wallet',
      (state: FarmRoomState) => {
        state.players[players.bob.user.uid].vouchers += 1000
      },
    ],
    [
      'extra hazard configuration',
      (state: FarmRoomState, uid: string) => {
        Object.assign(state.players[uid], { hazards: { dry: { percent: 0 } } })
      },
    ],
  ])('rejects direct state tampering: %s', async (_label, forge) => {
    const room = createRoom()
    await room.turn('alice', { type: 'join' })
    await room.turn('bob', { type: 'join' })
    await expect(
      room.rooms.alice.transact((current) => {
        const state = structuredClone(current!)
        state.lastAction = { type: 'join', ownerId: players.alice.user.uid, plotIndex: -1 }
        forge(state, players.alice.user.uid)
        return state
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
    await room.turn('alice', { type: 'buy-seed', cropId: 'radish', quantity: 1 })
  })

  test('a new farm cannot forge its starting wallet or omit the action scope', async () => {
    const room = createRoom()
    await expect(
      room.rooms.alice.transact((_current, turn) => {
        const state = changeFarm(null, { type: 'join' }, turn)
        state.players[turn.player.uid].vouchers = 999999
        return state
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
