import { describe, expect, test } from 'vitest'
import { applyFarmTransition, changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import {
  ANIMALS,
  DECORATIONS,
  PRODUCTION_LIMITS,
  RECIPES,
  WORKSHOPS,
  createProduction,
} from '@/plugins/games/qq-farm/model/production.catalog.ts'
import { ANIMAL_CATALOG } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { POND_CATALOG } from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import type { CropId, FarmAction, FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'
import { alice, bob, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'

const turn = (state: FarmRoomState, action: FarmAction, now = BASE_TIME) =>
  changeFarm(state, action, { player: alice, now })
const establishedFarm = () => {
  const state = seedRoomWithPlayers(alice, bob)
  state.players.alice.level = 30
  state.players.alice.pastureProgress = { xp: 0, level: 30 }
  state.players.alice.workshopProgress = { xp: 0, level: 30 }
  state.players.alice.coins = 1_000_000
  return state
}

describe('Farm production economy and persistence', () => {
  test('old saves stay unchanged until the acting player opens a production feature', () => {
    const old = establishedFarm()
    expect(normalizeRoomState(old)).toEqual(old)
    const next = turn(old, { type: 'adopt-animal', animal: 'cow' })
    expect(next.players.alice.production?.cow).toBe(true)
    expect(next.players.alice.coins).toBe(old.players.alice.coins - ANIMALS.cow.cost)
    expect(next.players.bob).toEqual(old.players.bob)
    expect(old.players.alice.production).toBeUndefined()
  })
  test('cow feed gates milk by timestamp and collection cannot run twice', () => {
    let state = turn(establishedFarm(), { type: 'adopt-animal', animal: 'cow' })
    expect(() => turn(state, { type: 'collect-milk' })).toThrow(/ready/)
    state = turn(state, { type: 'feed-cow' })
    expect(() => turn(state, { type: 'feed-cow' })).toThrow(/already/)
    expect(() =>
      turn(
        state,
        { type: 'collect-milk' },
        BASE_TIME + ANIMAL_CATALOG.cow.growMs + PRODUCTION_LIMITS.milkCycleMs - 1,
      ),
    ).toThrow(/ready/)
    state = turn(
      state,
      { type: 'collect-milk' },
      BASE_TIME + ANIMAL_CATALOG.cow.growMs + PRODUCTION_LIMITS.milkCycleMs,
    )
    expect(state.players.alice.production?.milk).toBe(2)
    expect(() =>
      turn(
        state,
        { type: 'collect-milk' },
        BASE_TIME + ANIMAL_CATALOG.cow.growMs + PRODUCTION_LIMITS.milkCycleMs,
      ),
    ).toThrow(/ready/)
  })
  test('all recipes turn real ingredients into 1.5x–2.5x value after a timer, once', () => {
    for (const recipe of Object.values(RECIPES)) {
      let state = establishedFarm()
      const stock = (state.players.alice.production = createProduction())
      stock.workshop = recipe.workshop
      stock.milk = recipe.milk
      let rawValue = recipe.milk * PRODUCTION_LIMITS.milkPrice
      for (const [id, count] of Object.entries(recipe.crops)) {
        state.players.alice.barn[id as CropId] = count
        rawValue += CROP_CATALOG[id as CropId].sellPrice * count
      }
      expect(recipe.sellPrice / rawValue).toBeGreaterThanOrEqual(1.5)
      expect(recipe.sellPrice / rawValue).toBeLessThanOrEqual(2.5)
      state = turn(state, { type: 'start-processing', recipeId: recipe.id })
      expect(state.players.alice.production?.milk).toBe(0)
      expect(() => turn(state, { type: 'start-processing', recipeId: recipe.id })).toThrow(
        recipe.workshop === 1 ? /current/ : /ingredients/,
      )
      expect(() =>
        turn(state, { type: 'collect-product' }, BASE_TIME + recipe.durationMs - 1),
      ).toThrow(/ready/)
      state = turn(state, { type: 'collect-product' }, BASE_TIME + recipe.durationMs)
      expect(() => turn(state, { type: 'collect-product' }, BASE_TIME + recipe.durationMs)).toThrow(
        /ready/,
      )
      const before = state.players.alice.coins
      state = turn(
        state,
        { type: 'sell-product', productId: recipe.id },
        BASE_TIME + recipe.durationMs,
      )
      expect(state.players.alice.coins).toBe(before + recipe.sellPrice)
      expect(() => turn(state, { type: 'sell-product', productId: recipe.id })).toThrow(/Nothing/)
    }
  })
  test('legacy fishing actions use timed pond slots, preserve stocks and remain deterministic', () => {
    const old = establishedFarm()
    let state = turn(old, { type: 'fish' })
    expect(turn(old, { type: 'fish' })).toEqual(state)
    expect(state.players.alice.coins).toBe(old.players.alice.coins - POND_CATALOG.carp.fryCost)
    expect(state.players.alice.production!.fish.carp).toBe(0)
    state = turn(state, { type: 'fish' })
    expect(() => turn(state, { type: 'fish' })).toThrow(/rest/)
    state = turn(state, { type: 'fish' }, BASE_TIME + POND_CATALOG.carp.growMs)
    expect(state.players.alice.production!.fish.carp).toBe(4)
    state = turn(state, { type: 'sell-fish', fishId: 'carp' }, BASE_TIME + POND_CATALOG.carp.growMs)
    expect(state.players.alice.production!.fish.carp).toBe(0)
    const full = establishedFarm()
    full.players.alice.production = createProduction()
    full.players.alice.production.fish.carp = 999
    const planted = turn(full, { type: 'fish' })
    const before = structuredClone(planted)
    expect(() => turn(planted, { type: 'fish' }, BASE_TIME + POND_CATALOG.carp.growMs)).toThrow(
      /full/,
    )
    expect(planted).toEqual(before)
  })
  test('late decorations consume coins once and are persisted', () => {
    const state = turn(establishedFarm(), { type: 'buy-decoration', decorationId: 'gazebo' })
    expect(state.players.alice.production?.decorations).toEqual(['gazebo'])
    expect(state.players.alice.coins).toBe(1_000_000 - DECORATIONS.gazebo.cost)
    expect(() => turn(state, { type: 'buy-decoration', decorationId: 'gazebo' })).toThrow(/already/)
    expect(normalizeRoomState(state)).toEqual(state)
  })
  test('processing tiers require workshop experience and machine investment', () => {
    for (const recipe of Object.values(RECIPES)) {
      const state = establishedFarm()
      const self = state.players.alice
      self.workshopProgress = { xp: 0, level: Math.max(1, recipe.level - 1) }
      self.production = createProduction()
      self.production.workshop = recipe.workshop
      self.production.milk = recipe.milk
      for (const [id, count] of Object.entries(recipe.crops)) self.barn[id as CropId] = count
      const before = structuredClone(state)
      if (recipe.level > 1)
        expect(() => turn(state, { type: 'start-processing', recipeId: recipe.id })).toThrow(
          /Unlocks/,
        )
      expect(state).toEqual(before)
      self.workshopProgress = { xp: 0, level: recipe.level }
      self.production.workshop = recipe.workshop - 1
      expect(() => turn(state, { type: 'start-processing', recipeId: recipe.id })).toThrow(
        /Upgrade your workshop/,
      )
    }
    let state = establishedFarm()
    const initial = state.players.alice.coins
    for (const offer of WORKSHOPS) {
      state.players.alice.workshopProgress = { xp: 0, level: Math.max(1, offer.level - 1) }
      if (offer.level > 1)
        expect(() => turn(state, { type: 'upgrade-workshop' })).toThrow(/Unlocks/)
      state.players.alice.workshopProgress = { xp: 0, level: offer.level }
      state = turn(state, { type: 'upgrade-workshop' })
    }
    expect(state.players.alice.coins).toBe(
      initial - WORKSHOPS.reduce((total, offer) => total + offer.cost, 0),
    )
  })
  test('late decorations cannot bypass requirements and timed fish farming has positive returns', () => {
    for (const [id, offer] of Object.entries(DECORATIONS)) {
      const action = { type: 'buy-decoration', decorationId: id } as FarmAction
      const state = establishedFarm()
      state.players.alice.level = offer.level - 1
      expect(() => turn(state, action)).toThrow(/Unlocks/)
      state.players.alice.level = offer.level
      state.players.alice.coins = offer.cost - 1
      expect(() => turn(state, action)).toThrow(/Not enough coins/)
      expect(state.players.alice.production).toBeUndefined()
    }
    const state = establishedFarm()
    state.players.alice.level = 1
    const initial = state.players.alice.coins
    const planted = turn(state, { type: 'fish' })
    const caught = turn(planted, { type: 'fish' }, BASE_TIME + POND_CATALOG.carp.growMs)
    const sold = turn(
      caught,
      { type: 'sell-fish', fishId: 'carp' },
      BASE_TIME + POND_CATALOG.carp.growMs,
    )
    expect(sold.players.alice.coins).toBe(
      initial +
        POND_CATALOG.carp.harvestQty * POND_CATALOG.carp.sellPrice -
        POND_CATALOG.carp.fryCost,
    )
  })
  test('starter crops support half-hour to two-hour visits with positive crop margins', () => {
    for (const id of ['radish', 'carrot', 'corn', 'daisy', 'tulip', 'cosmos'] as const) {
      const crop = CROP_CATALOG[id]
      expect(crop.growthSeconds).toBeGreaterThanOrEqual(30 * 60)
      expect(crop.growthSeconds).toBeLessThanOrEqual(120 * 60)
      expect(crop.baseYield * crop.sellPrice).toBeGreaterThan(crop.seedCost)
    }
  })
})

describe('bounded Farm social summaries', () => {
  test('a stale leave cannot acknowledge activity after a newer entry', () => {
    let state = establishedFarm()
    state = turn(state, { type: 'enter-farm' }, BASE_TIME + 2000)
    state = changeFarm(
      state,
      { type: 'visit-farm', ownerId: alice.uid },
      { player: bob, now: BASE_TIME + 3000 },
    )
    const before = structuredClone(state.players.alice.social)
    state = turn(
      state,
      { type: 'leave-farm', leftAt: BASE_TIME + 1000, seenVisits: 1 },
      BASE_TIME + 5000,
    )
    expect(state.players.alice.social).toEqual(before)
    const next = applyFarmTransition(
      state,
      { type: 'enter-farm' },
      { player: alice, now: BASE_TIME + 6000 },
    )
    expect(next.feedback.entrySummary?.visitors).toBe(1)
  })
  test('entry and leave cursors never move backward or beyond the visit count', () => {
    let state = establishedFarm()
    state.players.alice.social = { visits: 4, seenVisits: 3, lastSeenAt: BASE_TIME + 1000 }
    state = turn(
      state,
      { type: 'leave-farm', leftAt: BASE_TIME + 2000, seenVisits: 1 },
      BASE_TIME + 3000,
    )
    expect(state.players.alice.social).toEqual({
      visits: 4,
      seenVisits: 3,
      lastSeenAt: BASE_TIME + 2000,
    })
    state = turn(
      state,
      { type: 'leave-farm', leftAt: BASE_TIME + 3000, seenVisits: 100 },
      BASE_TIME + 3000,
    )
    expect(state.players.alice.social?.seenVisits).toBe(4)
    state = turn(state, { type: 'enter-farm' }, BASE_TIME + 2500)
    expect(state.players.alice.social?.lastSeenAt).toBe(BASE_TIME + 3000)
  })
  test('counts visits, deduplicates repeated openings and acknowledges entry summaries', () => {
    let state = establishedFarm()
    state = turn(state, { type: 'enter-farm' })
    state = changeFarm(
      state,
      { type: 'visit-farm', ownerId: 'alice' },
      { player: bob, now: BASE_TIME + 1000 },
    )
    state = changeFarm(
      state,
      { type: 'visit-farm', ownerId: 'alice' },
      { player: bob, now: BASE_TIME + 2000 },
    )
    expect(state.players.alice.social?.visits).toBe(1)
    const result = applyFarmTransition(
      state,
      { type: 'enter-farm' },
      { player: alice, now: BASE_TIME + 3000 },
    )
    expect(result.feedback.entrySummary?.visitors).toBe(1)
    expect(result.feedback.entrySummary?.entries[0].actorName).toBe('Bob')
    const again = applyFarmTransition(
      result.state,
      { type: 'enter-farm' },
      { player: alice, now: BASE_TIME + 4000 },
    )
    expect(again.feedback.entrySummary).toEqual({ visitors: 0, entries: [] })
  })
  test('retains no more than 20 recent events and expires entries after 7 days on entry', () => {
    let state = establishedFarm()
    for (let index = 0; index < 30; index++)
      state = changeFarm(
        state,
        { type: 'visit-farm', ownerId: 'alice' },
        { player: bob, now: BASE_TIME + index * 300_001 },
      )
    expect(state.players.alice.log).toHaveLength(20)
    expect(state.players.alice.social?.visits).toBe(30)
    const after = applyFarmTransition(
      state,
      { type: 'enter-farm' },
      { player: alice, now: BASE_TIME + 8 * 86_400_000 },
    )
    expect(after.state.players.alice.log).toHaveLength(0)
    expect(after.feedback.entrySummary?.visitors).toBe(30)
  })
})
