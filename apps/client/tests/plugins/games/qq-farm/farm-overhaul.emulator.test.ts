import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { FirestoreAdapter } from '@/kernel/firebase/firestore.adapter.ts'
import type { DataPort, User } from '@/kernel/sdk.ts'
import { createTestClient, signInTestUser } from '@tests/kernel/firebase/emulator.helper.ts'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import type { FarmAction, FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'
import { ANIMAL_IDS, ANIMAL_CATALOG } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import {
  RECIPE_IDS,
  WORKSHOP_RECIPES,
  PRODUCT_IDS,
} from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import { CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { FISH_IDS } from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import { orderFor } from '@/plugins/games/qq-farm/model/orders.helper.ts'
import { productionFor } from '@/plugins/games/qq-farm/model/production.helper.ts'
import { seedRoom } from './farm-security.fixture.ts'
import { BASE_TIME } from './farm.fixture.ts'

type PlayerName = 'alice' | 'bob' | 'carol'
type Client = ReturnType<typeof createTestClient>
const players = {} as Record<PlayerName, { client: Client; data: DataPort; user: User }>
beforeAll(async () => {
  for (const name of ['alice', 'bob', 'carol'] as const) {
    const client = createTestClient('overhaul-' + name)
    const uid = await signInTestUser(client, name)
    const { firestore } = await client.connectData()
    const user = { uid, displayName: name, avatar: { presetId: 'default' } }
    const data = new FirestoreAdapter(firestore, { player: () => user, now: () => BASE_TIME })
    players[name] = { client, data, user }
  }
})
afterAll(() => Promise.all(Object.values(players).map((player) => player.client.dispose())))
const openRoom = async () => {
  const id = 'overhaul-' + crypto.randomUUID()
  const ref = { collection: 'gameRooms', id: 'qq-farm__' + id } as const
  const rooms = {
    alice: players.alice.data.openGameRoom<FarmRoomState>('qq-farm', id),
    bob: players.bob.data.openGameRoom<FarmRoomState>('qq-farm', id),
    carol: players.carol.data.openGameRoom<FarmRoomState>('qq-farm', id),
  }
  const read = async () =>
    (await players.alice.data.transact((transaction) => transaction.get(ref)))!
      .state as unknown as FarmRoomState
  const turn = async (name: PlayerName, action: FarmAction, now = BASE_TIME) =>
    rooms[name].transact((state, context) => changeFarm(state, action, { ...context, now }))
  for (const name of ['alice', 'bob', 'carol'] as const) await turn(name, { type: 'join' })
  const state = await read()
  for (const farm of Object.values(state.players)) {
    farm.level = 30
    farm.pastureProgress = { xp: 0, level: 30 }
    farm.workshopProgress = { xp: 0, level: 30 }
    farm.coins = 10000000
    for (const id of CROP_IDS) farm.barn[id] = 20
    farm.barn.fodder = 1000
  }
  await seedRoom({ ref }, state)
  return { ref, rooms, read, turn }
}
describe('overhaul actions persist through enforced Firestore transactions', () => {
  test('independent activity progress migrates per actor through concurrent legacy-save writes', async () => {
    const room = await openRoom()
    const state = await room.read()
    for (const farm of Object.values(state.players)) {
      delete farm.pastureProgress
      delete farm.workshopProgress
    }
    const alice = players.alice.user.uid
    const bob = players.bob.user.uid
    const carol = players.carol.user.uid
    const untouched = structuredClone(state.players[carol])
    await seedRoom(room, state)
    await expect(room.turn('alice', { type: 'buy-animal', species: 'deer' })).rejects.toThrow(
      /unlocked/,
    )
    await Promise.all([
      room.turn('alice', { type: 'buy-animal', species: 'chicken' }),
      room.turn('bob', { type: 'buy-animal', species: 'cow' }),
    ])
    const saved = await room.read()
    for (const uid of [alice, bob]) {
      expect(saved.players[uid].pastureProgress).toEqual({ xp: 0, level: 1 })
      expect(saved.players[uid].workshopProgress).toEqual({ xp: 0, level: 1 })
      expect(saved.players[uid].level).toBe(30)
      expect(saved.players[uid].production?.animals).toHaveLength(1)
    }
    expect(saved.players[carol]).toEqual(untouched)
    expect(saved.schemaVersion).toBe(1)
    expect((await room.read()).players).toEqual(saved.players)
  })

  test('a collection milestone pays once across simultaneous transactions and reloads', async () => {
    const room = await openRoom()
    const alice = players.alice.user.uid
    const state = await room.read()
    const stock = productionFor(state.players[alice], BASE_TIME)
    stock.fishBook = 63
    await seedRoom({ ref: room.ref }, state)
    const before = state.players[alice].coins
    const action = { type: 'claim-book-milestone', category: 'fish' } as const
    const attempts = await Promise.allSettled([
      room.turn('alice', action),
      room.turn('alice', action),
    ])
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1)
    expect(attempts.filter((attempt) => attempt.status === 'rejected')).toHaveLength(1)
    const reloaded = await room.read()
    expect(reloaded.players[alice].coins).toBe(before + 1000)
    expect(reloaded.players[alice].production!.bookRewards).toBe(4)
    await expect(room.turn('alice', action)).rejects.toThrow(/already claimed/)
  })
  test('all twelve animals, visitor help, poop, theft and whole harvest preserve production ownership', async () => {
    const room = await openRoom()
    const alice = players.alice.user.uid
    const bob = players.bob.user.uid
    for (const enclosure of ['nest', 'pen'] as const)
      for (let i = 0; i < 2; i++) await room.turn('alice', { type: 'upgrade-enclosure', enclosure })
    for (const species of ANIMAL_IDS) await room.turn('alice', { type: 'buy-animal', species })
    await room.turn('alice', { type: 'add-fodder', quantity: 960, source: 'barn' })
    let state = await room.read()
    const animalIds = state.players[alice].production!.animals!.map((animal) => animal.id)
    expect(animalIds).toHaveLength(12)
    const ready = BASE_TIME + 8 * 3600000
    for (const animalId of animalIds)
      await room.turn('bob', { type: 'steal-pasture', ownerId: alice, animalId }, ready)
    await expect(
      room.turn('bob', { type: 'harvest-animal', animalId: animalIds[0] }, ready),
    ).rejects.toThrow(/no longer/)
    await room.turn('alice', { type: 'collect-all-pasture' }, ready)
    await room.turn('bob', { type: 'swat-mosquito', ownerId: alice }, ready)
    await room.turn('bob', { type: 'sweep-poop', ownerId: alice }, ready)
    await room.turn('alice', { type: 'sweep-poop', ownerId: alice }, ready)
    await room.turn('bob', { type: 'help-fodder', ownerId: alice, source: 'barn' }, ready)
    await room.turn('alice', { type: 'claim-daily-quest', questId: 'pasture' }, ready)
    state = await room.read()
    expect(state.players[alice].production!.poop).toBe(2)
    expect(state.players[bob].production!.poop).toBe(0)
    for (const species of ANIMAL_IDS)
      expect(state.players[bob].production!.byproducts![ANIMAL_CATALOG[species].byproductId]).toBe(
        1,
      )
    for (const animalId of animalIds)
      await room.turn('alice', { type: 'harvest-animal', animalId }, ready)
    state = await room.read()
    expect(state.players[alice].production!.animals).toEqual([])
    expect(state.players[alice].production!.milk).toBe(9)
    expect(state.players[alice].production!.animalBook).toBe(4095)
  })
  test('all fourteen recipes, six parallel machines, hot orders and daily claims use the correct inventories', async () => {
    const room = await openRoom()
    const alice = players.alice.user.uid
    let state = await room.read()
    const stock = productionFor(state.players[alice], BASE_TIME)
    stock.poop = 999
    for (const animal of Object.values(ANIMAL_CATALOG)) stock.byproducts[animal.byproductId] = 999
    stock.milk = 999
    for (const id of FISH_IDS) stock.fish[id] = 999
    await seedRoom(room, state)
    for (let i = 0; i < 6; i++) await room.turn('alice', { type: 'upgrade-workshop' })
    let now = BASE_TIME
    for (let first = 0; first < RECIPE_IDS.length; first += 6) {
      const batch = RECIPE_IDS.slice(first, first + 6)
      for (const [slot, recipeId] of batch.entries())
        await room.turn('alice', { type: 'start-machine', slot, recipeId }, now)
      expect((await room.read()).players[alice].production!.machines).toHaveLength(batch.length)
      now += 3600000
      for (const slot of batch.keys())
        await room.turn('alice', { type: 'collect-machine', slot }, now)
    }
    state = await room.read()
    const result = state.players[alice]
    expect(result.production!.recipeBook).toBe(16383)
    expect(result.items).toMatchObject({
      fertilizerNormal: 2,
      fertilizerFast: 1,
      fertilizerInstant: 1,
      dogFood: 1,
    })
    for (const id of ['crystal-berry', 'starfruit', 'golden-lotus'] as const)
      expect(result.seeds[id]).toBe(1)
    for (const id of PRODUCT_IDS) expect(result.production!.products[id]).toBe(1)
    await room.turn('alice', { type: 'claim-daily-quest', questId: 'workshop' }, now)
    state = await room.read()
    for (const id of PRODUCT_IDS) state.players[alice].production!.products[id] = 999
    await seedRoom(room, state)
    const order = orderFor(state.players[alice], now, 0)
    const action = {
      type: 'complete-order',
      slot: 0,
      dayKey: order.dayKey,
      generation: order.generation,
    } as const
    await room.turn('alice', action, now)
    await expect(room.turn('alice', action, now)).rejects.toThrow(/changed/)
    state = await room.read()
    expect(state.players[alice].production!.ordersCompletedToday).toBe(1)
    const next = orderFor(state.players[alice], now, 1)
    await room.turn(
      'alice',
      { type: 'refresh-order', slot: 1, dayKey: next.dayKey, generation: next.generation },
      now,
    )
    expect(WORKSHOP_RECIPES.cream.value).toBe(160)
  })
  test('six pond species, friend reserve, farm batches and check-in persist without rule changes', async () => {
    const room = await openRoom()
    const alice = players.alice.user.uid
    await room.turn('alice', { type: 'upgrade-pond' })
    await room.turn('alice', { type: 'upgrade-pond' })
    for (const [slot, fishId] of FISH_IDS.entries())
      await room.turn('alice', { type: 'plant-fry', slot, fishId })
    const ready = BASE_TIME + 45 * 60000
    await room.turn('bob', { type: 'steal-fish', ownerId: alice, slot: 0 }, ready)
    await room.turn('carol', { type: 'steal-fish', ownerId: alice, slot: 0 }, ready)
    await expect(
      room.turn('bob', { type: 'steal-fish', ownerId: alice, slot: 0 }, ready),
    ).rejects.toThrow(/visited|reserved/)
    for (const slot of FISH_IDS.keys())
      await room.turn('alice', { type: 'harvest-fish', slot }, ready)
    for (const id of FISH_IDS) await room.turn('alice', { type: 'sell-fish', fishId: id }, ready)
    for (let plotIndex = 0; plotIndex < 6; plotIndex++)
      await room.turn('alice', { type: 'plant', plotIndex, cropId: 'radish' }, ready)
    await room.turn('bob', { type: 'care-all', ownerId: alice }, ready + 240000)
    await room.turn('alice', { type: 'harvest-all' }, ready + 300001)
    await room.turn('alice', { type: 'plow-all' }, ready + 300001)
    await room.turn('alice', { type: 'claim-daily-quest', questId: 'harvest' }, ready + 300001)
    await room.turn('alice', { type: 'check-in' }, ready + 300001)
    await expect(room.turn('alice', { type: 'check-in' }, ready + 300001)).rejects.toThrow(
      /Already/,
    )
    const state = await room.read()
    expect(state.players[alice].production!.fishBook).toBe(63)
    expect(state.players[alice].production!.pondSlots).toEqual([])
    expect(state.players[alice].plots.slice(0, 6).every((plot) => plot.cropId === null)).toBe(true)
  })
})
