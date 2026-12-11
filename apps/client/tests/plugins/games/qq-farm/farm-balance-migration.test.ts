import { describe, expect, test } from 'vitest'
import { computeReadyAt } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import {
  ANIMAL_CATALOG,
  FODDER_SCALE,
  FODDER_UNIT,
  LEGACY_ANIMAL_TIMES,
} from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { animalTimings, settlePasture } from '@/plugins/games/qq-farm/model/pasture.helper.ts'
import { POND_CATALOG, fishGrowMs } from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import { createProduction } from '@/plugins/games/qq-farm/model/production.catalog.ts'
import { productionFor } from '@/plugins/games/qq-farm/model/production.helper.ts'
import { migrateProduction } from '@/plugins/games/qq-farm/model/production-migration.helper.ts'
import { FarmRoomStateSchema } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { act, establishedRoom, stockOf } from './farm-overhaul.fixture.ts'
import { BASE_TIME } from './farm.fixture.ts'

describe('live saves retain their current timers during the balance update', () => {
  test('keeps an old crop deadline and applies the new duration only to the next season', () => {
    const old = establishedRoom()
    Object.assign(old.players.alice.plots[0], {
      cropId: 'strawberry',
      season: 1,
      plantedAt: BASE_TIME,
    })
    const plot = old.players.alice.plots[0]
    expect(computeReadyAt(plot)).toBe(BASE_TIME + 1_800_000)
    const next = act(old, { type: 'harvest', plotIndex: 0 }, BASE_TIME + 1_800_000)
    expect(next.players.alice.plots[0].timingVersion).toBe(2)
    expect(computeReadyAt(next.players.alice.plots[0])).toBe(BASE_TIME + 1_800_000 + 43_200_000)
    expect(plot.timingVersion).toBeUndefined()
    const fresh = act(establishedRoom(), { type: 'plant', plotIndex: 0, cropId: 'radish' })
    expect(computeReadyAt(fresh.players.alice.plots[0])).toBe(BASE_TIME + 1_800_000)
  })
  test('retains old fish timers while new fry receive their balanced duration', () => {
    const room = establishedRoom()
    stockOf(room).pondSlots.push({
      slot: 0,
      fishId: 'carp',
      placedAt: BASE_TIME,
      stolenCount: 0,
      stolenBySeats: 0,
    })
    expect(fishGrowMs(stockOf(room).pondSlots[0])).toBe(600_000)
    expect(() => act(room, { type: 'harvest-fish', slot: 0 }, BASE_TIME + 599_999)).toThrow(/ready/)
    const next = act(room, { type: 'harvest-fish', slot: 0 }, BASE_TIME + 600_000)
    const fresh = act(next, { type: 'plant-fry', slot: 0, fishId: 'carp' }, BASE_TIME + 600_000)
    expect(fishGrowMs(stockOf(fresh).pondSlots[0])).toBe(POND_CATALOG.carp.growMs)
    expect(fishGrowMs(stockOf(fresh).pondSlots[0])).toBe(1_800_000)
  })
  test('converts fractional old fodder exactly once and keeps old animal production periods', () => {
    const room = establishedRoom()
    const old = createProduction()
    old.cow = true
    old.animals = [
      {
        id: 'a-0',
        species: 'cow',
        enclosure: 'pen',
        placedAt: BASE_TIME - LEGACY_ANIMAL_TIMES.cow.growMs,
        lastProducedAt: BASE_TIME,
        cyclesDone: 0,
        readyBatches: 0,
        stolenBySeats: 0,
      },
    ]
    old.fodder = 10
    old.fodderUsed = 9_000_000
    old.troughUpdatedAt = BASE_TIME
    const before = structuredClone(old)
    room.players.alice.production = old
    const stock = productionFor(room.players.alice, BASE_TIME)
    expect(old).toEqual(before)
    expect(stock.fodderUsed).toBe(9_000_000 * FODDER_SCALE)
    expect(animalTimings(stock.animals[0])).toEqual(LEGACY_ANIMAL_TIMES.cow)
    expect(migrateProduction(stock, BASE_TIME + 1000)).toEqual(stock)
    settlePasture(stock, BASE_TIME + LEGACY_ANIMAL_TIMES.cow.cycleMs)
    expect(stock.animals[0]).toMatchObject({ cyclesDone: 1, readyBatches: 1, fedMs: 0 })
    expect(stock.fodder).toBe(7)
    expect(stock.fodderUsed).toBe(FODDER_UNIT / 2)
    expect(FarmRoomStateSchema.safeParse(room).success).toBe(true)
  })
  test('new animals snapshot balanced timing and retain partial progress across reloads', () => {
    let room = act(establishedRoom(), { type: 'buy-animal', species: 'cow' })
    room = act(room, { type: 'add-fodder', source: 'barn', quantity: 30 })
    const cow = stockOf(room).animals[0]
    const timing = animalTimings(cow)
    expect(animalTimings(cow)).toEqual({
      growMs: ANIMAL_CATALOG.cow.growMs,
      cycleMs: ANIMAL_CATALOG.cow.cycleMs,
    })
    const halfway = BASE_TIME + timing.growMs + timing.cycleMs / 2
    const stock = stockOf(room)
    settlePasture(stock, halfway)
    const halfwaySave = structuredClone(room)
    const deadline = BASE_TIME + timing.growMs + timing.cycleMs
    settlePasture(stock, deadline)
    const reloaded = productionFor(halfwaySave.players.alice, halfway)
    settlePasture(reloaded, deadline)
    expect(reloaded).toEqual(stock)
    expect(stock.animals[0].readyBatches).toBe(1)
  })
})
