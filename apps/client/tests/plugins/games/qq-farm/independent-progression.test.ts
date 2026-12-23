import { describe, expect, test } from 'vitest'
import { applyFarmTransition, changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { grantXp } from '@/plugins/games/qq-farm/actions/ledger.helper.ts'
import { GUARD_DOG_CATALOG } from '@/plugins/games/qq-farm/model/constants.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { ANIMAL_CATALOG } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { getProgress } from '@/plugins/games/qq-farm/model/progression.helper.ts'
import { computeReadyAt, xpForNextLevel } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { FarmRoomStateSchema } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { rollsDogCatch } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import { WORKSHOP_RECIPES } from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import { orderFor } from '@/plugins/games/qq-farm/model/orders.helper.ts'
import { localizeFarmMessage } from '@/plugins/games/qq-farm/model/feedback.helper.ts'
import { alice, bob, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'
import { establishedRoom, act, stockOf } from './farm-overhaul.fixture.ts'

describe('independent Farm activities', () => {
  test('a high Farm level cannot buy an animal without pasture experience', () => {
    const room = seedRoomWithPlayers(alice)
    room.players.alice.level = 30
    room.players.alice.coins = 10_000
    expect(() =>
      changeFarm(room, { type: 'buy-animal', species: 'deer' }, { player: alice, now: BASE_TIME }),
    ).toThrow(/unlocked/)
  })

  test('a new pasture can buy its starter without first gaining Farm levels', () => {
    const room = seedRoomWithPlayers(alice)
    const next = changeFarm(
      room,
      { type: 'buy-animal', species: 'chicken' },
      { player: alice, now: BASE_TIME },
    )
    expect(next.players.alice.production?.animals?.[0].species).toBe('chicken')
  })

  test('guard dogs use the custom moderate per-plot catch rates', () => {
    expect(Object.values(GUARD_DOG_CATALOG).map((dog) => dog.catchChancePercent)).toEqual([
      10, 15, 18, 20, 24, 28, 34, 40,
    ])
  })

  test('reading legacy progress is passive and migration only defaults the acting player', () => {
    const room = establishedRoom()
    for (const farm of Object.values(room.players)) {
      delete farm.pastureProgress
      delete farm.workshopProgress
    }
    const stock = stockOf(room)
    stock.animals.push({
      id: 'legacy-deer',
      species: 'deer',
      enclosure: 'pen',
      placedAt: BASE_TIME,
      lastProducedAt: BASE_TIME,
      cyclesDone: 0,
      readyBatches: 0,
      stolenBySeats: 0,
    })
    stock.workshop = 6
    stock.machines = [{ slot: 5, recipeId: 'royal-feast', readyAt: BASE_TIME + 1 }]
    const original = structuredClone(room)
    expect(getProgress(room.players.alice, 'pasture')).toEqual({ xp: 0, level: 1 })
    expect(normalizeRoomState(room)).toEqual(room)
    expect(room).toEqual(original)
    const next = act(room, { type: 'join' })
    expect(next.players.alice).toEqual({
      ...original.players.alice,
      pastureProgress: { xp: 0, level: 1 },
      workshopProgress: { xp: 0, level: 1 },
    })
    expect(next.players.bob).toEqual(original.players.bob)
    expect(act(room, { type: 'join' })).toEqual(next)
    expect(act(next, { type: 'join' }, BASE_TIME + 1000)).toEqual(next)
    expect(
      act(next, { type: 'collect-machine', slot: 5 }, BASE_TIME + 1).players.alice.production
        ?.products['royal-feast'],
    ).toBe(1)
    expect(room).toEqual(original)
  })

  test('domain rewards level only the chosen activity, and zero rewards do not create progress', () => {
    const farm = seedRoomWithPlayers(alice).players.alice
    farm.level = 2
    delete farm.pastureProgress
    const original = structuredClone(farm)
    expect(grantXp(farm, 0, BASE_TIME, alice, 'pasture')).toBe(0)
    expect(farm).toEqual(original)
    expect(grantXp(farm, -1, BASE_TIME, alice, 'pasture')).toBe(0)
    expect(grantXp(farm, xpForNextLevel(1), BASE_TIME, alice, 'pasture')).toBe(1)
    expect(getProgress(farm, 'pasture')).toEqual({ xp: 0, level: 2 })
    expect(getProgress(farm, 'farm')).toEqual({ xp: original.xp, level: original.level })
    expect(getProgress(farm, 'workshop')).toEqual({ xp: 0, level: 1 })
    expect(farm.coins).toBe(original.coins + 300)
  })

  test('a new workshop buys its first machine and makes cream without Farm experience', () => {
    let room = seedRoomWithPlayers(alice)
    room.players.alice.coins = 1000
    room = act(room, { type: 'upgrade-workshop' })
    stockOf(room).milk = 2
    const original = structuredClone(room)
    room = act(room, { type: 'start-processing', recipeId: 'cream' })
    room = act(room, { type: 'collect-product' }, BASE_TIME + WORKSHOP_RECIPES.cream.durationMs)
    expect(getProgress(room.players.alice, 'farm')).toEqual(
      getProgress(original.players.alice, 'farm'),
    )
    expect(getProgress(room.players.alice, 'workshop').xp).toBe(WORKSHOP_RECIPES.cream.craftXp)
    expect(() => act(room, { type: 'start-machine', recipeId: 'royal-feast', slot: 0 })).toThrow(
      /Workshop/,
    )
  })

  test('pasture-only experience does not unlock Farm fish, and new pasture rewards stay separate', () => {
    let room = seedRoomWithPlayers(alice)
    room.players.alice.level = 25
    room.players.alice.pastureProgress = { xp: 0, level: 24 }
    room.players.alice.coins = 10_000
    expect(() => act(room, { type: 'plant-fry', fishId: 'arowana', slot: 0 })).toThrow(/unlocked/)
    room = act(room, { type: 'adopt-animal', animal: 'cat' })
    const original = structuredClone(room.players.alice)
    room = act(room, { type: 'pet-cat' })
    expect(getProgress(room.players.alice, 'pasture').xp).toBe(10)
    expect(getProgress(room.players.alice, 'farm')).toEqual(getProgress(original, 'farm'))
    expect(getProgress(room.players.alice, 'workshop')).toEqual(getProgress(original, 'workshop'))
  })

  test('orders never require higher pasture or workshop experience than the player has', () => {
    const room = establishedRoom()
    const farm = room.players.alice
    farm.pastureProgress = farm.workshopProgress = { xp: 0, level: 1 }
    stockOf(room).workshop = 6
    for (let generation = 0; generation < 100; generation++) {
      stockOf(room).orderGenerations[0] = generation
      for (const item of orderFor(farm, BASE_TIME, 0).ingredients) {
        if (item.kind === 'byproduct')
          expect(
            Object.values(ANIMAL_CATALOG).find((spec) => spec.byproductId === item.id)!.level,
          ).toBeLessThanOrEqual(1)
        if (item.kind === 'product') expect(WORKSHOP_RECIPES[item.id].level).toBeLessThanOrEqual(1)
      }
    }
  })

  test.each(['pasture', 'workshop'] as const)('%s daily XP cannot advance Farm', (domain) => {
    const room = establishedRoom()
    const farm = room.players.alice
    stockOf(room).dailyQuests = {
      dayKey: Math.floor(BASE_TIME / 86_400_000),
      harvested: 0,
      cared: 0,
      crafted: 1,
      claimedMask: 0,
      pastureCollected: 3,
      hazardsCleared: 0,
      helped: 0,
      ordersCompleted: 0,
    }
    const next = act(room, { type: 'claim-daily-quest', questId: domain })
    expect(getProgress(next.players.alice, 'farm')).toEqual(getProgress(farm, 'farm'))
    expect(getProgress(next.players.alice, domain).xp).toBe(domain === 'pasture' ? 80 : 100)
  })

  test.each(['pastureProgress', 'workshopProgress'] as const)(
    '%s rejects corrupt bounds',
    (field) => {
      for (const progress of [
        { xp: -1, level: 1 },
        { xp: 0, level: 0 },
        { xp: 0.5, level: 1 },
        { xp: 0, level: Infinity },
      ]) {
        const room = seedRoomWithPlayers(alice)
        room.players.alice[field] = progress
        expect(FarmRoomStateSchema.safeParse(room).success).toBe(false)
      }
    },
  )

  test.each([
    'shiba',
    'spotted',
    'dachshund',
    'husky',
    'shepherd',
    'bulldog',
    'mastiff',
    'panda-guard',
  ] as const)(
    '%s has measured moderate odds and positive theft value for crops >= minimumBite',
    (breed) => {
      const room = establishedRoom()
      const plot = room.players.alice.plots[0]
      const dog = { breed, fedUntil: BASE_TIME + 1_000_000 }
      let caught = 0
      for (let index = 0; index < 10_000; index++) {
        caught += Number(rollsDogCatch(alice.uid, 'visitor-' + index, plot, dog, BASE_TIME + index))
      }
      expect(Math.abs(caught / 100 - GUARD_DOG_CATALOG[breed].catchChancePercent)).toBeLessThan(1)
      for (const crop of Object.values(CROP_CATALOG).filter(
        (entry) => entry.sellPrice >= GUARD_DOG_CATALOG[breed].minimumBite,
      )) {
        const chance = GUARD_DOG_CATALOG[breed].catchChancePercent / 100
        const penalty = Math.max(GUARD_DOG_CATALOG[breed].minimumBite, crop.sellPrice)
        expect((1 - chance) * crop.sellPrice - chance * penalty).toBeGreaterThan(0)
      }
    },
  )

  test.each(['mastiff', 'panda-guard'] as const)(
    '%s enforces minimumBite on low-value crops and caps at thief balance',
    (breed) => {
      let room = establishedRoom()
      room = act(room, { type: 'plant', plotIndex: 0, cropId: 'radish' })
      const farm = room.players.alice
      const now = computeReadyAt(farm.plots[0]) + 1
      farm.dog = { breed, fedUntil: now + 1_000_000 }
      while (!rollsDogCatch(alice.uid, bob.uid, farm.plots[0], farm.dog, now))
        farm.plots[0].plantedAt--
      const action = { type: 'steal', ownerId: alice.uid, plotIndex: 0 } as const
      const expectedBite = GUARD_DOG_CATALOG[breed].minimumBite
      expect(expectedBite).toBeGreaterThan(CROP_CATALOG.radish.sellPrice)

      const wealthy = structuredClone(room)
      wealthy.players.bob.coins = 100
      const aliceBefore = wealthy.players.alice.coins
      const fullResult = applyFarmTransition(wealthy, action, { player: bob, now })
      expect(fullResult.feedback.bittenByDog).toBe(true)
      expect(fullResult.state.players.bob.coins).toBe(100 - expectedBite)
      expect(fullResult.state.players.alice.coins).toBe(aliceBefore + expectedBite)

      const lowBalance = structuredClone(room)
      lowBalance.players.bob.coins = 5
      const aliceLowBefore = lowBalance.players.alice.coins
      const cappedResult = applyFarmTransition(lowBalance, action, { player: bob, now })
      expect(cappedResult.feedback.bittenByDog).toBe(true)
      expect(cappedResult.state.players.bob.coins).toBe(0)
      expect(cappedResult.state.players.alice.coins).toBe(aliceLowBefore + 5)
    },
  )

  test('a bite transfers one crop value, consumes the attempt and remains deterministic', () => {
    let room = establishedRoom()
    room = act(room, { type: 'plant', plotIndex: 0, cropId: 'radish' })
    const farm = room.players.alice
    const now = computeReadyAt(farm.plots[0]) + 1
    farm.dog = { breed: 'husky', fedUntil: now + 1_000_000 }
    while (!rollsDogCatch(alice.uid, bob.uid, farm.plots[0], farm.dog, now))
      farm.plots[0].plantedAt--
    const action = { type: 'steal', ownerId: alice.uid, plotIndex: 0 } as const
    const turn = { player: bob, now }
    const original = structuredClone(room)
    const result = applyFarmTransition(room, action, turn)
    expect(applyFarmTransition(room, action, turn)).toEqual(result)
    expect(result.feedback.bittenByDog).toBe(true)
    expect(result.state.players.bob.coins).toBe(
      room.players.bob.coins - CROP_CATALOG.radish.sellPrice,
    )
    expect(() => changeFarm(result.state, action, turn)).toThrow(/already visited/)
    expect(room).toEqual(original)
  })

  test('husky owners can adopt dachshund and switch freely between owned guard dogs', () => {
    let room = establishedRoom()
    room.players.alice.level = 20
    room.players.alice.coins = 50_000
    room = act(room, { type: 'adopt-dog', breed: 'husky' })
    const fedAfterHusky = room.players.alice.dog.fedUntil
    room = act(room, { type: 'adopt-dog', breed: 'dachshund' })
    expect(room.players.alice.dog.breed).toBe('dachshund')
    expect(room.players.alice.dog.ownedBreeds).toEqual(['husky', 'dachshund'])
    expect(() => act(room, { type: 'adopt-dog', breed: 'dachshund' })).toThrow(/already own/)

    const fedAfterDachshund = room.players.alice.dog.fedUntil
    expect(fedAfterDachshund).toBeGreaterThanOrEqual(fedAfterHusky)
    const coinsBeforeSwitch = room.players.alice.coins
    room = act(room, { type: 'switch-dog', breed: 'husky' })
    expect(room.players.alice.dog.breed).toBe('husky')
    expect(room.players.alice.dog.fedUntil).toBe(fedAfterDachshund)
    expect(room.players.alice.coins).toBe(coinsBeforeSwitch)
    expect(() => act(room, { type: 'switch-dog', breed: 'shiba' })).toThrow(/Adopt/)
    expect(() => act(room, { type: 'switch-dog', breed: 'husky' })).toThrow(/already on duty/)
  })

  test('domain unlock and level messages remain localized', () => {
    expect(localizeFarmMessage('tc', 'Unlocks at Pasture Lv.4.')).toContain('牧場等級 4')
    expect(localizeFarmMessage('tc', 'Unlocks at Workshop Lv.4.')).toContain('加工坊等級 4')
    expect(localizeFarmMessage('tc', 'Reached Workshop Lv.2! Earned +300 bonus coins.')).toContain(
      '加工坊升至等級 2',
    )
  })
})
