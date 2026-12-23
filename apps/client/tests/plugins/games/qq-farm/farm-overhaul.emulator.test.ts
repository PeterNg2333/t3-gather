import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { FirestoreAdapter } from '@/kernel/firebase/firestore.adapter.ts'
import type { DataPort, User } from '@/kernel/sdk.ts'
import { createTestClient, signInTestUser } from '@tests/kernel/firebase/emulator.helper.ts'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import type {
  AnimalId,
  ByproductId,
  EffectivePlotConditions,
  FarmAction,
  FarmRoomState,
} from '@/plugins/games/qq-farm/model/types.ts'
import {
  ANIMAL_IDS,
  ANIMAL_CATALOG,
  ENCLOSURE_UPGRADES,
  PASTURE_LIMITS,
} from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import {
  RECIPE_IDS,
  WORKSHOP_RECIPES,
  PRODUCT_IDS,
} from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import { CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import {
  computeGrowthDurationMs,
  computeReadyAt,
  evaluatePlot,
} from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { GROWTH_THRESHOLDS } from '@/plugins/games/qq-farm/model/constants.ts'
import { FISH_IDS, POND_CATALOG } from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import { orderFor } from '@/plugins/games/qq-farm/model/orders.helper.ts'
import { byproductCount, productionFor } from '@/plugins/games/qq-farm/model/production.helper.ts'
import type { AnimalSpec } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { seedRoom } from './farm-security.fixture.ts'
import { BASE_TIME } from './farm.fixture.ts'

type PlayerName = 'alice' | 'bob' | 'carol'
type Client = ReturnType<typeof createTestClient>
const players = {} as Record<PlayerName, { client: Client; data: DataPort; user: User }>
const TOP_UNLOCK_LEVEL = Math.max(...Object.values(ANIMAL_CATALOG).map((spec) => spec.level))
const ANIMAL_BATCHES = [ANIMAL_IDS]
const needsCare = (conditions: EffectivePlotConditions) =>
  conditions.dry || conditions.weeds > 0 || conditions.pests > 0
const slowest = (specs: readonly AnimalSpec[], cycles: (spec: AnimalSpec) => number) =>
  Math.max(...specs.map((spec) => spec.growMs + cycles(spec) * spec.cycleMs))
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
    farm.level = TOP_UNLOCK_LEVEL
    farm.pastureProgress = { xp: 0, level: TOP_UNLOCK_LEVEL }
    farm.workshopProgress = { xp: 0, level: TOP_UNLOCK_LEVEL }
    farm.coins = 10000000
    for (const id of CROP_IDS) farm.barn[id] = 20
    farm.barn.fodder = 1000
  }
  await seedRoom({ ref }, state)
  return { ref, rooms, read, turn }
}
type FarmTestRoom = Awaited<ReturnType<typeof openRoom>>
const cleanPasture = async (room: FarmTestRoom, now: number) => {
  const alice = players.alice.user.uid
  await room.turn('bob', { type: 'swat-mosquito', ownerId: alice }, now)
  await room.turn('bob', { type: 'sweep-poop', ownerId: alice }, now)
  await room.turn('alice', { type: 'sweep-poop', ownerId: alice }, now)
  await room.turn('bob', { type: 'help-fodder', ownerId: alice, source: 'barn' }, now)
  await room.turn('alice', { type: 'claim-daily-quest', questId: 'pasture' }, now)
  const state = await room.read()
  expect(state.players[alice].production!.poop).toBe(2)
  expect(state.players[players.bob.user.uid].production!.poop).toBe(0)
}
const raiseBatch = async (
  room: FarmTestRoom,
  batch: readonly AnimalId[],
  start: number,
  withVisitorCare: boolean,
) => {
  const alice = players.alice.user.uid
  const bob = players.bob.user.uid
  const specs = batch.map((species) => ANIMAL_CATALOG[species])
  for (const species of batch) await room.turn('alice', { type: 'buy-animal', species }, start)
  const lifetimeFodder = specs.reduce((sum, spec) => sum + spec.fodderPerCycle * spec.maxCycles, 0)
  await room.turn('alice', { type: 'add-fodder', quantity: lifetimeFodder, source: 'barn' }, start)
  let state = await room.read()
  const animalIds = state.players[alice].production!.animals!.map((animal) => animal.id)
  expect(animalIds).toHaveLength(batch.length)
  const before = productionFor(state.players[bob], start)
  const loot = new Map<ByproductId, number>()
  for (const { byproductId } of specs)
    loot.set(
      byproductId,
      (loot.get(byproductId) ?? byproductCount(before, byproductId)) + PASTURE_LIMITS.stealQuantity,
    )
  const ready = start + slowest(specs, () => 1)
  for (const animalId of animalIds)
    await room.turn('bob', { type: 'steal-pasture', ownerId: alice, animalId }, ready)
  await expect(
    room.turn('bob', { type: 'harvest-animal', animalId: animalIds[0] }, ready),
  ).rejects.toThrow(/no longer/)
  await room.turn('alice', { type: 'collect-all-pasture' }, ready)
  if (withVisitorCare) await cleanPasture(room, ready)
  state = await room.read()
  const stolen = productionFor(state.players[bob], ready)
  for (const [id, count] of loot) expect(byproductCount(stolen, id)).toBe(count)
  const retired = start + slowest(specs, (spec) => spec.maxCycles)
  await room.turn('alice', { type: 'collect-all-pasture' }, retired)
  for (const animalId of animalIds)
    await room.turn('alice', { type: 'harvest-animal', animalId }, retired)
  expect((await room.read()).players[alice].production!.animals).toEqual([])
  return retired
}
describe('overhaul actions persist through enforced Firestore transactions', () => {
  test('simultaneous training and full pond purchases spend each limited resource once', async () => {
    const room = await openRoom()
    const id = players.alice.user.uid
    const state = await room.read()
    state.players[id].barn.fodder = 1
    await seedRoom(room, state)
    for (const action of [
      { type: 'train-domain', domain: 'farm', crops: { fodder: 1 }, xp: 4 },
      { type: 'plant-fry', quantity: 2, fishId: 'carp' },
    ] as const) {
      const attempts = await Promise.allSettled([
        room.turn('alice', action),
        room.turn('alice', action),
      ])
      expect(attempts.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    }
    const farm = (await room.read()).players[id]
    expect(farm.coins).toBe(10000000 - 4 - 2 * POND_CATALOG.carp.fryCost)
    expect(farm.production?.pondSlots).toHaveLength(2)
    expect(farm.barn.fodder).toBe(0)
    expect(farm.xp).toBe(4)
  })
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
      expect(saved.players[uid].level).toBe(TOP_UNLOCK_LEVEL)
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
    stock.fishBook = 2 ** FISH_IDS.length - 1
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
  test('every animal, visitor help, poop, theft and whole harvest preserve production ownership', async () => {
    const room = await openRoom()
    for (const enclosure of ['nest', 'pen'] as const)
      for (let i = 1; i < ENCLOSURE_UPGRADES[enclosure].length; i++)
        await room.turn('alice', { type: 'upgrade-enclosure', enclosure })
    let now = BASE_TIME
    for (const [round, batch] of ANIMAL_BATCHES.entries())
      now = await raiseBatch(room, batch, now, round === 0)
    const stock = (await room.read()).players[players.alice.user.uid].production!
    const cow = ANIMAL_CATALOG.cow
    expect(stock.milk).toBe(cow.maxCycles * cow.batchQty - PASTURE_LIMITS.stealQuantity)
    expect(stock.animalBook).toBe(2 ** ANIMAL_IDS.length - 1)
  })
  test('all recipes, six parallel machines, hot orders and daily claims use the correct inventories', async () => {
    const room = await openRoom()
    const alice = players.alice.user.uid
    let state = await room.read()
    const stock = productionFor(state.players[alice], BASE_TIME)
    stock.poop = 999
    for (const animal of Object.values(ANIMAL_CATALOG)) stock.byproducts[animal.byproductId] = 999
    stock.milk = 999
    for (const id of FISH_IDS) stock.fish[id] = 999
    await seedRoom(room, state)
    for (let i = 0; i < 8; i++) await room.turn('alice', { type: 'upgrade-workshop' })
    let now = BASE_TIME
    for (let first = 0; first < RECIPE_IDS.length; first += 8) {
      const batch = RECIPE_IDS.slice(first, first + 8)
      for (const [slot, recipeId] of batch.entries())
        await room.turn('alice', { type: 'start-machine', slot, recipeId }, now)
      expect((await room.read()).players[alice].production!.machines).toHaveLength(batch.length)
      now += Math.max(...batch.map((recipeId) => WORKSHOP_RECIPES[recipeId].durationMs))
      for (const slot of batch.keys())
        await room.turn('alice', { type: 'collect-machine', slot }, now)
    }
    state = await room.read()
    const result = state.players[alice]
    expect(result.production!.recipeBook).toBe(2 ** RECIPE_IDS.length - 1)
    expect(result.items).toMatchObject({
      fertilizerNormal: 2,
      fertilizerFast: 1,
      fertilizerInstant: 1,
      dogFood: 1,
    })
    for (const id of [
      'crystal-berry',
      'starfruit',
      'golden-lotus',
      'snow-lotus',
      'treasure-bowl',
    ] as const)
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
  })
  test('all pond species, friend reserve, farm batches and check-in persist without rule changes', async () => {
    const room = await openRoom()
    const alice = players.alice.user.uid
    for (let upgrade = 0; upgrade < 5; upgrade++) await room.turn('alice', { type: 'upgrade-pond' })
    for (const [slot, fishId] of FISH_IDS.slice(0, 12).entries())
      await room.turn('alice', { type: 'plant-fry', slot, fishId })
    let ready = BASE_TIME + 86400000
    await room.turn('bob', { type: 'steal-fish', ownerId: alice, slot: 0 }, ready)
    await room.turn('carol', { type: 'steal-fish', ownerId: alice, slot: 0 }, ready)
    await expect(
      room.turn('bob', { type: 'steal-fish', ownerId: alice, slot: 0 }, ready),
    ).rejects.toThrow(/visited|reserved/)
    for (const slot of FISH_IDS.slice(0, 12).keys())
      await room.turn('alice', { type: 'harvest-fish', slot }, ready)
    for (const fishId of FISH_IDS.slice(12))
      await room.turn('alice', { type: 'plant-fry', fishId, quantity: 1 }, ready)
    ready += 86400000
    for (const fishId of FISH_IDS.slice(12))
      await room.turn('alice', { type: 'harvest-fish', fishId }, ready)
    for (const id of FISH_IDS) await room.turn('alice', { type: 'sell-fish', fishId: id }, ready)
    for (let plotIndex = 0; plotIndex < 6; plotIndex++)
      await room.turn('alice', { type: 'plant', plotIndex, cropId: 'radish' }, ready)
    const sown = (await room.read()).players[alice].plots.slice(0, 6)
    const careAt =
      ready +
      Math.ceil(
        Math.max(...sown.map(computeGrowthDurationMs)) * GROWTH_THRESHOLDS.pestTriggerProgress,
      )
    expect(sown.some((plot) => needsCare(evaluatePlot(plot, careAt)))).toBe(true)
    await room.turn('bob', { type: 'care-all', ownerId: alice }, careAt)
    const field = (await room.read()).players[alice].plots.slice(0, 6)
    const ripe = Math.max(...field.map(computeReadyAt))
    await room.turn('alice', { type: 'harvest-all' }, ripe)
    await room.turn('alice', { type: 'plow-all' }, ripe)
    await room.turn('alice', { type: 'claim-daily-quest', questId: 'harvest' }, ripe)
    await room.turn('alice', { type: 'check-in' }, ripe)
    await expect(room.turn('alice', { type: 'check-in' }, ripe)).rejects.toThrow(/Already/)
    const state = await room.read()
    expect(state.players[alice].production!.fishBook).toBe(2 ** FISH_IDS.length - 1)
    expect(state.players[alice].production!.pondSlots).toEqual([])
    expect(state.players[alice].plots.slice(0, 6).every((plot) => plot.cropId === null)).toBe(true)
  })
})
