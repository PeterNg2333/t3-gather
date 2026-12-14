import legacyJson from './legacy-v1.fixture.json?raw'
import { describe, expect, test } from 'vitest'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { CROP_IDS, LEGACY_CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { FarmRoomStateSchema, normalizeRoomState } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { splitFarmPart } from '@/plugins/games/qq-farm/model/sync.helper.ts'
import { migrateProduction } from '@/plugins/games/qq-farm/model/production-migration.helper.ts'
import { ANIMAL_CATALOG } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { alice, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'
import { maxedPlayer, maxedRoom } from './farm-capacity.fixture.ts'

const legacy = (): unknown => JSON.parse(legacyJson)
const firestoreStringBytes = (value: string): number =>
  new TextEncoder().encode(value).byteLength + 1
const firestoreValueBytes = (value: unknown): number => {
  if (value === null || typeof value === 'boolean') return 1
  if (typeof value === 'number' || value instanceof Date) return 8
  if (typeof value === 'string') return firestoreStringBytes(value)
  if (Array.isArray(value))
    return value.reduce((sum: number, entry: unknown) => sum + firestoreValueBytes(entry), 0)
  if (typeof value === 'object')
    return (
      32 +
      Object.entries(value).reduce(
        (sum, [key, entry]: [string, unknown]) =>
          sum + firestoreStringBytes(key) + firestoreValueBytes(entry),
        0,
      )
    )
  throw new Error('Unsupported Firestore fixture value.')
}

describe('v1 production save preservation', () => {
  test('parses the independent frozen pre-overhaul snapshot without rewriting reads', () => {
    const old = legacy()
    expect(FarmRoomStateSchema.safeParse(old).success).toBe(true)
    expect(normalizeRoomState(old)).toEqual(old)
    const frozen = normalizeRoomState(old)
    expect(Object.keys(frozen.players.alice.seeds).sort()).toEqual([...LEGACY_CROP_IDS].sort())
    expect(frozen.players.alice.production!.job).toEqual({
      recipeId: 'cream',
      readyAt: BASE_TIME + 600000,
    })
  })
  test('migrates only Alice, preserves all old fields, and creates one mature cow and one machine job', () => {
    const old = normalizeRoomState(legacy())
    const before = JSON.stringify(old)
    const next = normalizeRoomState(old, 'alice', BASE_TIME)
    expect(next.schemaVersion).toBe(1)
    expect(JSON.stringify(old)).toBe(before)
    expect(JSON.stringify(next.players.bob)).toBe(JSON.stringify(old.players.bob))
    const previous = old.players.alice
    const farm = next.players.alice
    for (const id of LEGACY_CROP_IDS) {
      expect(farm.seeds[id]).toBe(previous.seeds[id])
      expect(farm.barn[id]).toBe(previous.barn[id])
    }
    for (const id of CROP_IDS.filter(
      (id) => !(LEGACY_CROP_IDS as readonly string[]).includes(id),
    )) {
      expect(farm.seeds[id]).toBe(0)
      expect(farm.barn[id]).toBe(0)
    }
    const stock = farm.production!
    expect(stock).toMatchObject({
      cow: true,
      cat: true,
      milk: 5,
      byproducts: { milk: 5 },
      fodder: 40,
      workshop: 2,
      fish: { carp: 3, trout: 1, koi: 0 },
      decorations: ['windmill', 'gazebo'],
      products: { cream: 2, jam: 3, bouquet: 1 },
      job: null,
      animalSeq: 1,
    })
    expect(stock.animals).toEqual([
      {
        id: 'a-0',
        species: 'cow',
        enclosure: 'pen',
        placedAt: BASE_TIME - ANIMAL_CATALOG.cow.growMs,
        lastProducedAt: BASE_TIME,
        cyclesDone: 0,
        readyBatches: 0,
        stolenBySeats: 0,
      },
    ])
    expect(stock.machines).toEqual([{ slot: 0, recipeId: 'cream', readyAt: BASE_TIME + 600000 }])
    for (const key of [
      'coins',
      'vouchers',
      'xp',
      'level',
      'items',
      'dog',
      't3Time',
      'dailyHelps',
      'plots',
      'log',
      'social',
    ] as const)
      expect(farm[key]).toEqual(previous[key])
    for (const key of [
      'fedUntil',
      'milkReadyAt',
      'catPettedAt',
      'casts',
      'nextFishingAt',
      'fishBook',
    ] as const)
      expect(stock[key]).toEqual(previous.production![key])
    expect(FarmRoomStateSchema.safeParse(next).success).toBe(true)
  })
  test('is deterministic on retries and idempotent after a later reload', () => {
    const first = normalizeRoomState(legacy(), 'alice', BASE_TIME)
    expect(normalizeRoomState(legacy(), 'alice', BASE_TIME)).toEqual(first)
    expect(normalizeRoomState(first, 'alice', BASE_TIME + 3600000)).toEqual(first)
  })
  test('the real legacy collect action finishes the migrated cream once, preserving milk and Bob', () => {
    const old = normalizeRoomState(legacy())
    expect(() =>
      changeFarm(old, { type: 'collect-product' }, { player: alice, now: BASE_TIME + 599999 }),
    ).toThrow(/ready/)
    const next = changeFarm(
      old,
      { type: 'collect-product' },
      { player: alice, now: BASE_TIME + 600000 },
    )
    expect(next.players.alice.production!.products.cream).toBe(3)
    expect(next.players.alice.production!.milk).toBe(5)
    expect(next.players.alice.production!.byproducts!.milk).toBe(5)
    expect(next.players.alice.production!.machines).toEqual([])
    expect(next.players.bob).toEqual(old.players.bob)
    expect(() =>
      changeFarm(next, { type: 'collect-product' }, { player: alice, now: BASE_TIME + 600000 }),
    ).toThrow(/ready/)
    expect(
      changeFarm(old, { type: 'collect-product' }, { player: alice, now: BASE_TIME + 600000 }),
    ).toEqual(next)
  })
  test('does not create a cow or reset zero values in a modern empty enclosure', () => {
    const stock = normalizeRoomState(legacy()).players.alice.production!
    Object.assign(stock, {
      animals: [],
      animalSeq: 12,
      fodder: 0,
      troughUpdatedAt: 1,
      poop: 0,
      byproducts: { milk: 0 },
      machines: [],
      job: null,
    })
    const migrated = migrateProduction(stock, BASE_TIME)
    expect(migrated).toMatchObject({
      animals: [],
      animalSeq: 12,
      fodder: 0,
      troughUpdatedAt: 1,
      poop: 0,
      byproducts: { milk: 0 },
      machines: [],
    })
    stock.cow = false
    delete stock.animals
    expect(migrateProduction(stock, BASE_TIME).animals).toEqual([])
  })
  test('preserves independent legacy and existing machine jobs without silently discarding either', () => {
    const stock = normalizeRoomState(legacy()).players.alice.production!
    stock.machines = [{ slot: 1, recipeId: 'jam', readyAt: BASE_TIME + 1 }]
    const migrated = migrateProduction(stock, BASE_TIME)
    expect(migrated.machines).toEqual(stock.machines)
    expect(migrated.job).toEqual(stock.job)
  })
  test('accepts absent production, null rooms and empty rooms without writing other players', () => {
    expect(normalizeRoomState(null)).toEqual({ schemaVersion: 1, players: {} })
    expect(normalizeRoomState({ schemaVersion: 1, players: {} })).toEqual({
      schemaVersion: 1,
      players: {},
    })
    const room = seedRoomWithPlayers(alice)
    expect(normalizeRoomState(room, 'alice', BASE_TIME).players.alice.production).toBeUndefined()
  })
  test('preserves all expanded catalog data through schema parsing and normalization', () => {
    const farm = maxedPlayer(0)
    const room = { schemaVersion: 1, players: { [farm.uid]: farm } }
    const parsed = FarmRoomStateSchema.safeParse(room)
    expect(parsed.success).toBe(true)
    if (!parsed.success) throw parsed.error
    expect(parsed.data).toEqual(room)
    expect(normalizeRoomState(room, farm.uid, BASE_TIME)).toEqual(room)
  })
  test('keeps 50 maxed players below the Firestore limit with at least 32 KiB of headroom', () => {
    const state = maxedRoom()
    expect(FarmRoomStateSchema.safeParse(state).success).toBe(true)
    expect(Object.values(state.players)).toHaveLength(50)
    for (const farm of Object.values(state.players)) {
      expect(farm.plots).toHaveLength(18)
      expect(farm.production!.animals).toHaveLength(20)
      expect(farm.production!.machines).toHaveLength(6)
      expect(farm.production!.pondSlots).toHaveLength(6)
      expect(farm.production!.orderGenerations).toHaveLength(3)
      expect(farm.log).toHaveLength(20)
    }
    const partBytes = new TextEncoder().encode(
      JSON.stringify(splitFarmPart(Object.values(state.players)[0]).state),
    ).byteLength
    expect(partBytes).toBeLessThan(65_536)
    const document = {
      gameId: 'qq-farm',
      roomId: 'team-farm',
      schemaVersion: 1,
      revision: 999999,
      updatedAt: '2026-12-08T00:00:00.000Z',
      updatedBy: Object.keys(state.players)[0],
      state,
    }
    const bytes = new TextEncoder().encode(JSON.stringify(document)).byteLength
    const storedBytes =
      firestoreValueBytes(document) +
      firestoreStringBytes('gameRooms') +
      firestoreStringBytes('qq-farm__team-farm') +
      16
    console.info(
      'Farm maxed 50-player document: JSON ' +
        bytes +
        ' bytes; Firestore ' +
        storedBytes +
        ' bytes; source https://firebase.google.com/docs/firestore/storage-size',
    )
    expect(bytes).toBeLessThan(1_000_000)
    expect(storedBytes).toBeLessThan(1_048_576 - 32_768)
  })
})
