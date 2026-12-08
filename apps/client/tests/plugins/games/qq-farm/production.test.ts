import { describe, expect, test } from 'vitest'
import { applyFarmTransition, changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import {
  ANIMALS,
  DECORATIONS,
  PRODUCTION_LIMITS,
  RECIPES,
  WORKSHOPS,
  createProduction,
  fishForCast,
} from '@/plugins/games/qq-farm/model/production.catalog.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/state.dto.ts'
import type { CropId, FarmAction, FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'
import { alice, bob, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'

const turn = (state: FarmRoomState, action: FarmAction, now = BASE_TIME) =>
  changeFarm(state, action, { player: alice, now })
const establishedFarm = () => {
  const state = seedRoomWithPlayers(alice, bob)
  state.players.alice.level = 8
  state.players.alice.coins = 100_000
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
      turn(state, { type: 'collect-milk' }, BASE_TIME + PRODUCTION_LIMITS.milkCycleMs - 1),
    ).toThrow(/ready/)
    state = turn(state, { type: 'collect-milk' }, BASE_TIME + PRODUCTION_LIMITS.milkCycleMs)
    expect(state.players.alice.production?.milk).toBe(1)
    expect(() =>
      turn(state, { type: 'collect-milk' }, BASE_TIME + PRODUCTION_LIMITS.milkCycleMs),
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
        /current/,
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
  test('fishing retries are deterministic, rate-limited and collection stays bounded', () => {
    const old = establishedFarm()
    const first = turn(old, { type: 'fish' })
    expect(turn(old, { type: 'fish' })).toEqual(first)
    expect(first.players.alice.coins).toBe(old.players.alice.coins - PRODUCTION_LIMITS.baitCost)
    expect(() => turn(first, { type: 'fish' })).toThrow(/rest/)
    const id = fishForCast(alice.uid, 0, 8)
    expect(first.players.alice.production?.fish[id]).toBe(1)
    const sold = turn(first, { type: 'sell-fish', fishId: id })
    expect(sold.players.alice.production?.fish[id]).toBe(0)
    expect(sold.players.alice.production?.fishBook).toBe(first.players.alice.production?.fishBook)
    expect(fishForCast('any', 100, 1)).toBe('carp')
    const full = establishedFarm()
    full.players.alice.production = createProduction()
    full.players.alice.production.fish[id] = 999
    expect(() => turn(full, { type: 'fish' })).toThrow(/full/)
    expect(full.players.alice.coins).toBe(100_000)
  })
  test('late decorations consume coins once and are persisted', () => {
    const state = turn(establishedFarm(), { type: 'buy-decoration', decorationId: 'gazebo' })
    expect(state.players.alice.production?.decorations).toEqual(['gazebo'])
    expect(state.players.alice.coins).toBe(100_000 - DECORATIONS.gazebo.cost)
    expect(() => turn(state, { type: 'buy-decoration', decorationId: 'gazebo' })).toThrow(/already/)
    expect(normalizeRoomState(state)).toEqual(state)
  })
  test('processing tiers require both the farm level and workshop investment', () => {
    for (const recipe of Object.values(RECIPES)) {
      const state = establishedFarm()
      const self = state.players.alice
      self.level = recipe.level - 1
      self.production = createProduction()
      self.production.workshop = recipe.workshop
      self.production.milk = recipe.milk
      for (const [id, count] of Object.entries(recipe.crops)) self.barn[id as CropId] = count
      const before = structuredClone(state)
      expect(() => turn(state, { type: 'start-processing', recipeId: recipe.id })).toThrow(
        /Unlocks/,
      )
      expect(state).toEqual(before)
      self.level = recipe.level
      self.production.workshop = recipe.workshop - 1
      expect(() => turn(state, { type: 'start-processing', recipeId: recipe.id })).toThrow(
        /Upgrade your workshop/,
      )
    }
    let state = establishedFarm()
    const initial = state.players.alice.coins
    for (const offer of WORKSHOPS) {
      state.players.alice.level = offer.level - 1
      expect(() => turn(state, { type: 'upgrade-workshop' })).toThrow(/Unlocks/)
      state.players.alice.level = offer.level
      state = turn(state, { type: 'upgrade-workshop' })
    }
    expect(state.players.alice.coins).toBe(
      initial - WORKSHOPS.reduce((total, offer) => total + offer.cost, 0),
    )
  })
  test('late decorations cannot bypass level or coin requirements and fishing remains a sink', () => {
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
    const caught = turn(state, { type: 'fish' })
    const sold = turn(caught, { type: 'sell-fish', fishId: 'carp' })
    expect(sold.players.alice.coins).toBeLessThan(initial)
  })
  test('starter crops harvest within 5–15 minutes with positive gross crop margins', () => {
    for (const id of ['radish', 'carrot', 'corn', 'daisy', 'tulip', 'cosmos'] as const) {
      const crop = CROP_CATALOG[id]
      expect(crop.growthSeconds).toBeGreaterThanOrEqual(5 * 60)
      expect(crop.growthSeconds).toBeLessThanOrEqual(15 * 60)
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
