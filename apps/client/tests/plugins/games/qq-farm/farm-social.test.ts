import { describe, expect, test } from 'vitest'
import { applyFarmTransition, changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import {
  CARE_REWARDS,
  GUARD_DOG_CONFIG,
  GUARD_DOG_CATALOG,
} from '@/plugins/games/qq-farm/model/constants.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { canVisitorStealPlot, evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import {
  dogCatchChancePercent,
  isDogActive,
  rollsDogCatch,
} from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import {
  alice,
  bob,
  carol,
  BASE_TIME,
  createFakeRoom,
  seedRoomWithPlayers,
} from './farm.fixture.ts'

describe('qq-farm farm-social', () => {
  test('handles teammate sabotage, classic help rewards (+2 XP / +1 coin, 150/day cap), and stealing reserve', () => {
    let state = seedRoomWithPlayers(alice, bob, carol)
    state.players.alice.level = 2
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
    expect(canVisitorStealPlot(plot, state.players[carol.uid].seat, matureTime)).toBe(false)
  })

  test('supports configured guard dog catch mechanics and transaction retry determinism', async () => {
    let state = seedRoomWithPlayers(alice, bob)
    state.players[alice.uid].vouchers = 400
    state.players[alice.uid].coins = 1000

    state.players[alice.uid].level = 6
    state = changeFarm(
      state,
      { type: 'adopt-dog', breed: 'spotted', currency: 'vouchers' },
      { player: alice, now: BASE_TIME },
    )
    expect(state.players[alice.uid].dog.breed).toBe('spotted')
    expect(dogCatchChancePercent(state.players[alice.uid].dog)).toBe(
      GUARD_DOG_CATALOG.spotted.catchChancePercent,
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
    expect(result.state.players[bob.uid].coins).toBe(bobCoinsBefore - CROP_CATALOG.radish.sellPrice)
    expect(result.state.players[alice.uid].coins).toBe(
      aliceCoinsBefore + CROP_CATALOG.radish.sellPrice,
    )

    const fakeRoom = createFakeRoom()
    await fakeRoom.transact((current, turn) => changeFarm(current, { type: 'join' }, turn))
    await fakeRoom.transact((current, turn) =>
      changeFarm(current, { type: 'plant', plotIndex: 0, cropId: 'radish' }, turn),
    )
    expect(fakeRoom.read()?.players[alice.uid].plots[0].cropId).toBe('radish')
  })
})
