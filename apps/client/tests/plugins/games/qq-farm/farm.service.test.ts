import { describe, expect, test } from 'vitest'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { CARE_REWARDS, FERTILIZER_CONFIG } from '@/plugins/games/qq-farm/model/constants.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { computeReadyAt, evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { SOIL_CATALOG } from '@/plugins/games/qq-farm/model/land.catalog.ts'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { alice, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'

describe('qq-farm farm.service', () => {
  test('preserves a partial sale at the stock cap across reload and rejects a stale quantity', () => {
    const before = seedRoomWithPlayers(alice)
    before.players[alice.uid].barn.corn = 999
    const originalCoins = before.players[alice.uid].coins
    const after = changeFarm(
      before,
      { type: 'sell-crop', cropId: 'corn', quantity: 300 },
      { player: alice, now: BASE_TIME },
    )
    const reloaded = normalizeRoomState(after, alice.uid, BASE_TIME + 1_000)
    expect(reloaded.players[alice.uid].barn.corn).toBe(699)
    expect(reloaded.players[alice.uid].coins).toBe(
      originalCoins + 300 * CROP_CATALOG.corn.sellPrice,
    )
    expect(() =>
      changeFarm(
        reloaded,
        { type: 'sell-crop', cropId: 'corn', quantity: 999 },
        { player: alice, now: BASE_TIME + 2_000 },
      ),
    ).toThrow(/Choose 1 to 699/)
    expect(reloaded.players[alice.uid].barn.corn).toBe(699)
    const emptied = changeFarm(
      reloaded,
      { type: 'sell-crop', cropId: 'corn' },
      { player: alice, now: BASE_TIME + 3_000 },
    )
    expect(emptied.players[alice.uid].barn.corn).toBe(0)
    expect(emptied.players[alice.uid].coins).toBe(originalCoins + 999 * CROP_CATALOG.corn.sellPrice)
    expect(before.players[alice.uid].barn.corn).toBe(999)
  })

  test('supports multi-season crops (Strawberry & Watermelon) regrowth and final withered stubble', () => {
    let state = seedRoomWithPlayers(alice)
    state.players[alice.uid].level = 24
    state.players[alice.uid].coins = 5000

    state = changeFarm(
      state,
      { type: 'plant', plotIndex: 0, cropId: 'strawberry' },
      { player: alice, now: BASE_TIME },
    )
    expect(state.players[alice.uid].xp).toBe(CARE_REWARDS.plantXp)
    expect(state.players[alice.uid].plots[0].season).toBe(1)

    const s1Duration = CROP_CATALOG.strawberry.growthSeconds * 1000
    expect(evaluatePlot(state.players[alice.uid].plots[0], BASE_TIME + 1_000).stage).toBe('seed')
    expect(
      evaluatePlot(state.players[alice.uid].plots[0], BASE_TIME + s1Duration * 0.25).stage,
    ).toBe('sprout')
    expect(
      evaluatePlot(state.players[alice.uid].plots[0], BASE_TIME + s1Duration * 0.7).stage,
    ).toBe('growing')

    const s1HarvestTime = BASE_TIME + s1Duration + 1_000
    state = changeFarm(
      state,
      { type: 'harvest', plotIndex: 0 },
      { player: alice, now: s1HarvestTime },
    )
    expect(state.players[alice.uid].barn.strawberry).toBeGreaterThan(0)
    expect(state.players[alice.uid].plots[0].withered).toBe(false)
    expect(state.players[alice.uid].plots[0].season).toBe(2)
    expect(evaluatePlot(state.players[alice.uid].plots[0], s1HarvestTime + 1_000).stage).toBe(
      'sprout',
    )

    const s2Duration = CROP_CATALOG.strawberry.reMatureSeconds * 1000
    const s2HarvestTime = s1HarvestTime + s2Duration + 1_000
    state = changeFarm(
      state,
      { type: 'harvest', plotIndex: 0 },
      { player: alice, now: s2HarvestTime },
    )
    expect(state.players[alice.uid].plots[0].withered).toBe(true)
    expect(evaluatePlot(state.players[alice.uid].plots[0], s2HarvestTime).stage).toBe('withered')

    const xpBeforePlow = state.players[alice.uid].xp
    state = changeFarm(
      state,
      { type: 'plow', plotIndex: 0 },
      { player: alice, now: s2HarvestTime + 1_000 },
    )
    expect(state.players[alice.uid].plots[0].withered).toBe(false)
    expect(state.players[alice.uid].xp).toBe(xpBeforePlow + CARE_REWARDS.plowXp)
  })

  test('supports land expansion and soil upgrades with coins or T3 Vouchers and Black Soil triple yield', () => {
    let state = seedRoomWithPlayers(alice)
    state.players[alice.uid].vouchers = 5000
    state.players[alice.uid].coins = 2000
    state.players[alice.uid].level = 55

    state = changeFarm(
      state,
      { type: 'expand-plot', plotIndex: 6, currency: 'vouchers' },
      { player: alice, now: BASE_TIME },
    )
    expect(state.players[alice.uid].plots[6].unlocked).toBe(true)
    for (const plot of state.players[alice.uid].plots) plot.unlocked = true

    state = changeFarm(
      state,
      { type: 'upgrade-soil', plotIndex: 0, currency: 'vouchers' },
      { player: alice, now: BASE_TIME },
    )
    expect(state.players[alice.uid].plots[0].soil).toBe('red')

    state = changeFarm(
      state,
      { type: 'upgrade-soil', plotIndex: 0, currency: 'vouchers' },
      { player: alice, now: BASE_TIME },
    )
    expect(state.players[alice.uid].plots[0].soil).toBe('black')

    state.players[alice.uid].level = 20
    state = changeFarm(
      state,
      { type: 'plant', plotIndex: 0, cropId: 'rose' },
      { player: alice, now: BASE_TIME },
    )
    const blackPlot = state.players[alice.uid].plots[0]
    blackPlot.wateredAt = BASE_TIME + 1_000
    blackPlot.naturalWeedCleared = true
    blackPlot.naturalPestCleared = true
    const expectedReady =
      BASE_TIME +
      Math.round(CROP_CATALOG.rose.growthSeconds * 1000 * SOIL_CATALOG.black.growthTimeMultiplier)
    expect(computeReadyAt(blackPlot)).toBe(expectedReady)
    const cond = evaluatePlot(blackPlot, expectedReady + 1_000)
    expect(cond.maxYield).toBe(CROP_CATALOG.rose.baseYield * 3)
  })

  test('enforces Normal (1/season), Fast (unlimited), and Instant fertilizers', () => {
    let state = seedRoomWithPlayers(alice)
    state.players[alice.uid].level = 10
    state.players[alice.uid].vouchers = 300
    state.players[alice.uid].coins = 1000

    state = changeFarm(
      state,
      { type: 'buy-item', itemId: 'fertilizer-normal', quantity: 1, currency: 'coins' },
      { player: alice, now: BASE_TIME },
    )
    state = changeFarm(
      state,
      { type: 'buy-item', itemId: 'fertilizer-fast', quantity: 2, currency: 'vouchers' },
      { player: alice, now: BASE_TIME },
    )
    state = changeFarm(
      state,
      { type: 'buy-item', itemId: 'fertilizer-instant', quantity: 1, currency: 'vouchers' },
      { player: alice, now: BASE_TIME },
    )

    state = changeFarm(
      state,
      { type: 'plant', plotIndex: 0, cropId: 'marigold' },
      { player: alice, now: BASE_TIME },
    )
    const initialReady = computeReadyAt(state.players[alice.uid].plots[0])

    state = changeFarm(
      state,
      { type: 'fertilize', plotIndex: 0, kind: 'normal' },
      { player: alice, now: BASE_TIME + 1_000 },
    )
    expect(computeReadyAt(state.players[alice.uid].plots[0])).toBe(
      initialReady - FERTILIZER_CONFIG.normalReductionMs,
    )

    expect(() =>
      changeFarm(
        state,
        { type: 'fertilize', plotIndex: 0, kind: 'normal' },
        { player: alice, now: BASE_TIME + 2_000 },
      ),
    ).toThrow(/once per season/)

    state = changeFarm(
      state,
      { type: 'fertilize', plotIndex: 0, kind: 'fast' },
      { player: alice, now: BASE_TIME + 3_000 },
    )
    state = changeFarm(
      state,
      { type: 'fertilize', plotIndex: 0, kind: 'fast' },
      { player: alice, now: BASE_TIME + 4_000 },
    )
    expect(computeReadyAt(state.players[alice.uid].plots[0])).toBe(
      initialReady - FERTILIZER_CONFIG.normalReductionMs - 2 * FERTILIZER_CONFIG.fastReductionMs,
    )
    expect(evaluatePlot(state.players[alice.uid].plots[0], BASE_TIME + 5_000).stage).toBe('sprout')

    state = changeFarm(
      state,
      { type: 'plant', plotIndex: 1, cropId: 'carrot' },
      { player: alice, now: BASE_TIME + 5_000 },
    )
    state = changeFarm(
      state,
      { type: 'fertilize', plotIndex: 1, kind: 'instant' },
      { player: alice, now: BASE_TIME + 6_000 },
    )
    expect(evaluatePlot(state.players[alice.uid].plots[1], BASE_TIME + 6_000).stage).toBe('mature')
  })
})
