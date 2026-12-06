import { describe, expect, test } from 'vitest'
import type { Dispose, GameRoom, User } from '@/kernel/sdk.ts'
import {
  CLASSIC_CROP_SPECS,
  CLASSIC_SOIL_SPECS,
  CROP_CATALOG,
  SOIL_CATALOG,
  buildCropCatalog,
  buildLandExpansionTable,
  buildSoilCatalog,
} from '@/plugins/games/qq-farm/catalog.ts'
import {
  CARE_REWARDS,
  CLASSIC_FERTILIZER_SECONDS,
  FARM_TUNING,
  FERTILIZER_CONFIG,
  GUARD_DOG_CONFIG,
  PLAYER_DEFAULTS,
  PLOT_GRID,
  STEAL_CONFIG,
  T3_TIME_CONFIG,
  buildFertilizerDurationsMs,
} from '@/plugins/games/qq-farm/constants.ts'
import { applyFarmTransition, changeFarm } from '@/plugins/games/qq-farm/farm.service.ts'
import {
  canVisitorStealPlot,
  computeReadyAt,
  dogCatchChancePercent,
  evaluatePlot,
  isDogActive,
  projectT3VoucherProgress,
  rollsDogCatch,
  xpForNextLevel,
} from '@/plugins/games/qq-farm/growth.helper.ts'
import { sanitizeRoomId } from '@/plugins/games/qq-farm/state.dto.ts'
import type { FarmRoomState } from '@/plugins/games/qq-farm/types.ts'

const alice: User = { uid: 'alice', displayName: 'Alice', avatar: { presetId: 'default' } }
const bob: User = { uid: 'bob', displayName: 'Bob', avatar: { presetId: 'default' } }
const carol: User = { uid: 'carol', displayName: 'Carol', avatar: { presetId: 'default' } }

const BASE_TIME = 1_700_000_000_000

const createFakeRoom = (): GameRoom<FarmRoomState> & { read(): FarmRoomState | null } => {
  let state: FarmRoomState | null = null
  const listeners = new Set<(next: FarmRoomState | null) => void>()

  return {
    read: () => state,
    subscribe(receive): Dispose {
      listeners.add(receive)
      receive(state)
      return () => {
        listeners.delete(receive)
      }
    },
    async transact(change): Promise<void> {
      const retryDraft = change(state, { player: alice, now: BASE_TIME })
      const finalDraft = change(state, { player: alice, now: BASE_TIME })
      expect(retryDraft).toEqual(finalDraft)
      state = finalDraft
      listeners.forEach((listener) => listener(state))
    },
  }
}

const seedRoomWithPlayers = (...users: User[]): FarmRoomState => {
  let state: FarmRoomState | null = null
  for (const user of users) {
    state = changeFarm(state, { type: 'join' }, { player: user, now: BASE_TIME })
  }
  return state!
}

describe('qq-farm pure game engine', () => {
  test('scales classic 1.0x QQ Farm tables cleanly across difficultyRatio values', () => {
    expect(FARM_TUNING.difficultyRatio).toBe(0.5)

    const classic = buildCropCatalog(1)
    const halved = buildCropCatalog(0.5)
    const fast = buildCropCatalog(0.1)

    expect(classic.radish.growthSeconds).toBe(10 * 3600)
    expect(halved.radish.growthSeconds).toBe(5 * 3600)
    expect(fast.radish.growthSeconds).toBe(3600)

    expect(classic.strawberry.unlockLevel).toBe(10)
    expect(halved.strawberry.unlockLevel).toBe(5)
    expect(fast.strawberry.unlockLevel).toBe(1)
    expect(halved.strawberry.growthSeconds).toBe(12 * 3600)
    expect(halved.strawberry.reMatureSeconds).toBe(5.5 * 3600)

    expect(halved.radish.seedCost).toBe(CLASSIC_CROP_SPECS.radish.seedCost)
    expect(fast.radish.sellPrice).toBe(CLASSIC_CROP_SPECS.radish.sellPrice)

    const classicSoils = buildSoilCatalog(1)
    const halvedSoils = buildSoilCatalog(0.5)
    const fastSoils = buildSoilCatalog(0.1)
    expect(classicSoils.red.unlockLevel).toBe(CLASSIC_SOIL_SPECS.red.unlockLevel)
    expect(halvedSoils.red.unlockLevel).toBe(10)
    expect(halvedSoils.red.upgradeCost).toBe(5000)
    expect(halvedSoils.black.yieldMultiplier).toBe(2)
    expect(fastSoils.gold.unlockLevel).toBe(5)

    const halvedExpansions = buildLandExpansionTable(0.5)
    const fastExpansions = buildLandExpansionTable(0.1)
    expect(halvedExpansions[0].cost).toBe(1500)
    expect(halvedExpansions[0].unlockLevel).toBe(2)
    expect(fastExpansions[0].cost).toBe(300)

    expect(xpForNextLevel(1, 1)).toBe(200)
    expect(xpForNextLevel(1, 0.5)).toBe(100)
    expect(xpForNextLevel(5, 0.5)).toBe(500)
    expect(xpForNextLevel(1, 0.1)).toBe(20)

    const classicFert = buildFertilizerDurationsMs(1)
    const halvedFert = buildFertilizerDurationsMs(0.5)
    const fastFert = buildFertilizerDurationsMs(0.1)
    expect(classicFert.normalReductionMs).toBe(CLASSIC_FERTILIZER_SECONDS.normal * 1000)
    expect(halvedFert.normalReductionMs).toBe(3600 * 1000)
    expect(halvedFert.fastReductionMs).toBe(2.5 * 3600 * 1000)
    expect(fastFert.fastReductionMs).toBe(1800 * 1000)
  })

  test('sanitizes room ids and initializes classic starter wallet and plots', () => {
    expect(sanitizeRoomId('team-farm')).toBe('team-farm')
    expect(sanitizeRoomId('  invalid room!!  ')).toBe('invalid-room--')
    expect(sanitizeRoomId('')).toBe('team-farm')

    const state = seedRoomWithPlayers(alice)
    const farm = state.players[alice.uid]
    expect(farm.coins).toBe(PLAYER_DEFAULTS.startingCoins)
    expect(farm.vouchers).toBe(PLAYER_DEFAULTS.startingVouchers)
    expect(farm.plots).toHaveLength(PLOT_GRID.totalPlots)
    expect(farm.plots.filter((plot) => plot.unlocked)).toHaveLength(PLOT_GRID.initialUnlockedPlots)
    expect(farm.seeds.radish).toBe(PLAYER_DEFAULTS.startingRadishSeeds)
  })

  test('supports multi-season crops (Strawberry & Watermelon) regrowth and final withered stubble', () => {
    let state = seedRoomWithPlayers(alice)
    state.players[alice.uid].level = 10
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

  test('supports land expansion and soil upgrades with coins or T3 Vouchers and Black Soil double yield', () => {
    let state = seedRoomWithPlayers(alice)
    state.players[alice.uid].vouchers = 1500
    state.players[alice.uid].coins = 2000

    state = changeFarm(
      state,
      { type: 'expand-plot', plotIndex: 6, currency: 'vouchers' },
      { player: alice, now: BASE_TIME },
    )
    expect(state.players[alice.uid].plots[6].unlocked).toBe(true)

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

    state.players[alice.uid].level = 10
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
    expect(cond.maxYield).toBe(CROP_CATALOG.rose.baseYield * 2)
  })

  test('tracks T3 online time with 5-minute clamp, 100/hr rate, and 1200 daily cap', () => {
    let state = seedRoomWithPlayers(alice)
    const startVouchers = state.players[alice.uid].vouchers

    const projection = projectT3VoucherProgress(state.players[alice.uid].t3Time, BASE_TIME + 72_000)
    expect(projection.pendingVouchers).toBe(2)

    state = changeFarm(
      state,
      { type: 't3-heartbeat' },
      { player: alice, now: BASE_TIME + 10 * 60 * 1000 },
    )
    const maxPerTickVouchers = Math.floor(
      T3_TIME_CONFIG.maxHeartbeatDeltaMs / T3_TIME_CONFIG.msPerVoucher,
    )
    expect(state.players[alice.uid].vouchers).toBe(startVouchers + maxPerTickVouchers)

    state.players[alice.uid].t3Time.dailyEarned = T3_TIME_CONFIG.maxDailyVouchers - 1
    state.players[alice.uid].t3Time.accruedMs = 0
    const beforeCap = state.players[alice.uid].vouchers
    const res = applyFarmTransition(
      state,
      { type: 'claim-t3-vouchers' },
      { player: alice, now: BASE_TIME + 15 * 60 * 1000 },
    )
    expect(res.state.players[alice.uid].vouchers).toBe(beforeCap + 1)
    expect(res.state.players[alice.uid].t3Time.dailyEarned).toBe(T3_TIME_CONFIG.maxDailyVouchers)

    const cappedRes = applyFarmTransition(
      res.state,
      { type: 'claim-t3-vouchers' },
      { player: alice, now: BASE_TIME + 20 * 60 * 1000 },
    )
    expect(cappedRes.state.players[alice.uid].vouchers).toBe(beforeCap + 1)
    expect(cappedRes.feedback.message).toMatch(/cap/i)
  })

  test('enforces Normal (1/season), Fast (unlimited), and Instant fertilizers', () => {
    let state = seedRoomWithPlayers(alice)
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
      { type: 'plant', plotIndex: 0, cropId: 'radish' },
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
    expect(evaluatePlot(state.players[alice.uid].plots[0], BASE_TIME + 5_000).stage).toBe('mature')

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

  test('handles teammate sabotage, classic help rewards (+2 XP / +1 coin, 150/day cap), and stealing reserve', () => {
    let state = seedRoomWithPlayers(alice, bob, carol)
    state = changeFarm(
      state,
      { type: 'plant', plotIndex: 0, cropId: 'carrot' },
      { player: alice, now: BASE_TIME },
    )

    state = changeFarm(
      state,
      { type: 'sabotage-weed', ownerId: alice.uid, plotIndex: 0 },
      { player: bob, now: BASE_TIME + 10_000 },
    )
    const carolCoinsBefore = state.players[carol.uid].coins
    state = changeFarm(
      state,
      { type: 'weed', ownerId: alice.uid, plotIndex: 0 },
      { player: carol, now: BASE_TIME + 12_000 },
    )
    expect(state.players[carol.uid].coins).toBe(carolCoinsBefore + CARE_REWARDS.visitorHelpCoins)
    expect(state.players[carol.uid].xp).toBe(CARE_REWARDS.visitorHelpXp)

    state.players[carol.uid].dailyHelps.count = CARE_REWARDS.dailyVisitorHelpCap
    state = changeFarm(
      state,
      { type: 'sabotage-pest', ownerId: alice.uid, plotIndex: 0 },
      { player: carol, now: BASE_TIME + 13_000 },
    )
    const coinsAtCap = state.players[carol.uid].coins
    state = changeFarm(
      state,
      { type: 'spray', ownerId: alice.uid, plotIndex: 0 },
      { player: carol, now: BASE_TIME + 14_000 },
    )
    expect(state.players[carol.uid].coins).toBe(coinsAtCap)

    const matureTime = BASE_TIME + CROP_CATALOG.carrot.growthSeconds * 1000 + 5_000
    const condBefore = evaluatePlot(state.players[alice.uid].plots[0], matureTime)
    state = changeFarm(
      state,
      { type: 'steal', ownerId: alice.uid, plotIndex: 0 },
      { player: bob, now: matureTime },
    )
    expect(state.players[bob.uid].barn.carrot).toBe(1)

    const plot = state.players[alice.uid].plots[0]
    plot.stolenCount = condBefore.maxYield - condBefore.ownerReserve
    expect(canVisitorStealPlot(plot, carol.uid, matureTime)).toBe(false)
  })

  test('supports Shiba (40%) and Spotted Guard Dog (50%) catch mechanics and transaction retry determinism', async () => {
    let state = seedRoomWithPlayers(alice, bob)
    state.players[alice.uid].vouchers = 400
    state.players[alice.uid].coins = 1000

    state = changeFarm(
      state,
      { type: 'adopt-dog', breed: 'spotted', currency: 'vouchers' },
      { player: alice, now: BASE_TIME },
    )
    expect(state.players[alice.uid].dog.breed).toBe('spotted')
    expect(dogCatchChancePercent(state.players[alice.uid].dog)).toBe(
      STEAL_CONFIG.spottedCatchChancePercent,
    )
    expect(isDogActive(state.players[alice.uid].dog, BASE_TIME + 1_000)).toBe(true)
    expect(
      isDogActive(state.players[alice.uid].dog, BASE_TIME + GUARD_DOG_CONFIG.foodDurationMs + 1),
    ).toBe(false)

    state = changeFarm(
      state,
      { type: 'plant', plotIndex: 0, cropId: 'radish' },
      { player: alice, now: BASE_TIME },
    )
    const plot = state.players[alice.uid].plots[0]
    const matureBase = BASE_TIME + CROP_CATALOG.radish.growthSeconds * 1000 + 5_000

    let biteTimestamp = matureBase
    while (!rollsDogCatch(alice.uid, bob.uid, plot, state.players[alice.uid].dog, biteTimestamp)) {
      biteTimestamp += 1_000
    }

    const aliceCoinsBefore = state.players[alice.uid].coins
    const bobCoinsBefore = state.players[bob.uid].coins
    const result = applyFarmTransition(
      state,
      { type: 'steal', ownerId: alice.uid, plotIndex: 0 },
      { player: bob, now: biteTimestamp },
    )
    expect(result.feedback.bittenByDog).toBe(true)
    expect(result.state.players[bob.uid].coins).toBe(
      bobCoinsBefore - STEAL_CONFIG.dogBiteCoinPenalty,
    )
    expect(result.state.players[alice.uid].coins).toBe(
      aliceCoinsBefore + STEAL_CONFIG.dogBiteCoinPenalty,
    )

    const fakeRoom = createFakeRoom()
    await fakeRoom.transact((current, turn) => changeFarm(current, { type: 'join' }, turn))
    await fakeRoom.transact((current, turn) =>
      changeFarm(current, { type: 'plant', plotIndex: 0, cropId: 'radish' }, turn),
    )
    expect(fakeRoom.read()?.players[alice.uid].plots[0].cropId).toBe('radish')
  })
})
