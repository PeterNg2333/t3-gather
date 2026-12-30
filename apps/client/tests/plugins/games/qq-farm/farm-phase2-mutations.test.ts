import { createElement } from 'react'
import { describe, expect, test } from 'vitest'
import { toPartKey, type RoomView } from '@/kernel/sdk.ts'
import { applyFarmTransition } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { CROP_CATALOG, CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import {
  MUTATION_LIMITS,
  RAT_SHOP_CATALOG,
} from '@/plugins/games/qq-farm/model/mutation.catalog.ts'
import {
  canBlessAnimal,
  effectiveMutationChance,
  formatWeightKg,
  pastureGiantLeaderboard,
  pickRareSeedReward,
  readMutationState,
  rollCropMutation,
} from '@/plugins/games/qq-farm/model/mutation.helper.ts'
import {
  farmActionUids,
  partitionFarmTransition,
} from '@/plugins/games/qq-farm/model/partition-transition.helper.ts'
import { ANIMAL_CATALOG } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { pastureYield } from '@/plugins/games/qq-farm/model/production.helper.ts'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { FarmRoomStateSchema } from '@/plugins/games/qq-farm/model/state.dto.ts'
import type { FarmBoard, FarmPart } from '@/plugins/games/qq-farm/model/sync.dto.ts'
import { splitFarmPart } from '@/plugins/games/qq-farm/model/sync.helper.ts'
import { FARM_TOKEN_IDS } from '@/plugins/games/qq-farm/model/tokens.catalog.ts'
import { WEATHER_IDS, WEATHER_WINDOW_MS } from '@/plugins/games/qq-farm/model/weather.catalog.ts'
import { currentWeather, weatherForecast } from '@/plugins/games/qq-farm/model/weather.helper.ts'
import { FarmHudBar } from '@/plugins/games/qq-farm/overlay/FarmHudBar.tsx'
import { FarmRatShopModal } from '@/plugins/games/qq-farm/overlay/FarmRatShopModal.tsx'
import { act, dave, establishedRoom, stockOf } from './farm-overhaul.fixture.ts'
import { alice, BASE_TIME, bob, carol } from './farm.fixture.ts'
import { overlayFor, renderFarm } from './farm-ui.fixture.ts'

describe('global deterministic weather', () => {
  test('returns identical weather for the same timestamp and covers all 6 kinds', () => {
    const first = currentWeather(BASE_TIME)
    const second = currentWeather(BASE_TIME)
    expect(second).toEqual(first)
    expect(first.remainingMs).toBeGreaterThan(0)
    expect(first.remainingMs).toBeLessThanOrEqual(WEATHER_WINDOW_MS)
    const seen = new Set(
      Array.from(
        { length: 240 },
        (_, index) => currentWeather(BASE_TIME + index * WEATHER_WINDOW_MS).id,
      ),
    )
    expect([...seen].sort()).toEqual([...WEATHER_IDS].sort())
  })

  test('clamps negative or non-finite timestamps and generates upcoming forecast', () => {
    expect(currentWeather(-500).slot).toBe(0)
    expect(currentWeather(Number.NaN).slot).toBe(0)
    const forecast = weatherForecast(BASE_TIME, 3)
    expect(forecast).toHaveLength(3)
    expect(forecast[0].slot).toBe(currentWeather(BASE_TIME).slot + 1)
    expect(forecast[2].slot).toBe(currentWeather(BASE_TIME).slot + 3)
  })
})

describe('crop mutations and catalyst', () => {
  test('effective mutation chance scales with soil, weather and catalyst up to cap', () => {
    expect(effectiveMutationChance('ordinary', 'sunny', false)).toBeCloseTo(0.05)
    expect(effectiveMutationChance('sapphire', 'rainbow', false)).toBeCloseTo(0.75)
    expect(effectiveMutationChance('sapphire', 'rainbow', true)).toBeCloseTo(
      MUTATION_LIMITS.maxChance,
    )
  })

  test('applying catalyst consumes stock, boosts mutation and clears on harvest', () => {
    let room = establishedRoom()
    const stock = stockOf(room, alice.uid)
    stock.mutation = {
      pinecones: 10,
      catalysts: 2,
      giantCharms: 0,
      cropMutatedTotal: 0,
      variantCounts: {},
    }
    room.players[alice.uid].plots[0].soil = 'sapphire'
    room = act(room, { type: 'plant', plotIndex: 0, cropId: 'radish' }, BASE_TIME, alice)
    room = act(room, { type: 'apply-catalyst', plotIndex: 0 }, BASE_TIME + 1000, alice)
    expect(room.players[alice.uid].plots[0].catalystUsed).toBe(true)
    expect(readMutationState(room.players[alice.uid]).catalysts).toBe(1)

    expect(() =>
      act(room, { type: 'apply-catalyst', plotIndex: 0 }, BASE_TIME + 2000, alice),
    ).toThrow(/already has a Mutation Catalyst/)

    let harvestNow = BASE_TIME + 12 * 3_600_000
    for (let step = 0; step < 30; step += 1) {
      const candidate = harvestNow + step * 60_000
      if (
        rollCropMutation({
          plot: room.players[alice.uid].plots[0],
          cropId: 'radish',
          season: 1,
          weather: currentWeather(candidate).id,
          now: candidate,
        })
      ) {
        harvestNow = candidate
        break
      }
    }
    const coinsBefore = room.players[alice.uid].coins
    const result = applyFarmTransition(
      room,
      { type: 'harvest', plotIndex: 0 },
      { player: alice, now: harvestNow },
    )
    expect(result.feedback.mutation).toBeTruthy()
    expect((result.feedback.pinecones ?? 0) > 0).toBe(true)
    expect(result.state.players[alice.uid].coins).toBeGreaterThan(coinsBefore)
    expect(result.state.players[alice.uid].plots[0].catalystUsed).toBeUndefined()
    expect(readMutationState(result.state.players[alice.uid]).cropMutatedTotal).toBe(1)
    expect(result.state.players[alice.uid].log[0]?.kind).toBe('mutation')
  })

  test('rejects catalyst without stock or on empty/mature plots', () => {
    const room = establishedRoom()
    expect(() => act(room, { type: 'apply-catalyst', plotIndex: 0 }, BASE_TIME, alice)).toThrow(
      /growing crop/,
    )
    const planted = act(room, { type: 'plant', plotIndex: 0, cropId: 'radish' }, BASE_TIME, alice)
    expect(() => act(planted, { type: 'apply-catalyst', plotIndex: 0 }, BASE_TIME, alice)).toThrow(
      /Mystery Rat/,
    )
  })
})

describe('pasture giant blessing, charms and weight leaderboard', () => {
  test('friend blessing triggers giant by 3rd teammate, gifts giant cub or fallback bonus', () => {
    let room = establishedRoom()
    room = act(room, { type: 'buy-animal', species: 'chicken' }, BASE_TIME, alice)
    const animalId = stockOf(room, alice.uid).animals[0].id
    expect(() =>
      act(room, { type: 'pet-friend-animal', ownerId: alice.uid, animalId }, BASE_TIME, alice),
    ).toThrow(/teammate pasture/)

    let triggeredBy: typeof bob | null = null
    for (const [index, visitor] of [bob, carol, dave].entries()) {
      const currentAnimal = stockOf(room, alice.uid).animals[0]
      if (currentAnimal.giant) break
      const transition = applyFarmTransition(
        room,
        { type: 'pet-friend-animal', ownerId: alice.uid, animalId },
        { player: visitor, now: BASE_TIME + (index + 1) * 1000 },
      )
      room = transition.state
      if (transition.feedback.giantTriggered) {
        triggeredBy = visitor
        break
      }
    }
    const giantAnimal = stockOf(room, alice.uid).animals[0]
    expect(giantAnimal.giant).toBe(true)
    expect(giantAnimal.weightTenths).toBeGreaterThan(0)
    expect(triggeredBy).not.toBeNull()
    expect(canBlessAnimal(giantAnimal, room.players[bob.uid].seat)).toBe(false)

    const visitorAnimals = stockOf(room, triggeredBy!.uid).animals
    expect(visitorAnimals.some((entry) => entry.species === 'chicken' && entry.giant)).toBe(true)

    const board = pastureGiantLeaderboard(room.players)
    expect(board.length).toBeGreaterThanOrEqual(2)
    expect(board[0].weightTenths).toBeGreaterThanOrEqual(board[1].weightTenths)
    expect(formatWeightKg(board[0].weightTenths)).toMatch(/^\d+\.\d kg$/)
  })

  test('owner giant charm transforms animal and boosts produce + whole harvest payouts', () => {
    let room = establishedRoom()
    room = act(room, { type: 'buy-animal', species: 'cow' }, BASE_TIME, alice)
    const stock = stockOf(room, alice.uid)
    stock.mutation = {
      pinecones: 0,
      catalysts: 0,
      giantCharms: 1,
      cropMutatedTotal: 0,
      variantCounts: {},
    }
    const animalId = stock.animals[0].id
    room = act(room, { type: 'use-giant-charm', animalId }, BASE_TIME + 5000, alice)
    const giant = stockOf(room, alice.uid).animals[0]
    expect(giant.giant).toBe(true)
    expect(readMutationState(room.players[alice.uid]).giantCharms).toBe(0)

    giant.cyclesDone = 1
    giant.readyBatches = 1
    expect(pastureYield(giant)).toBe(
      Math.ceil(ANIMAL_CATALOG.cow.batchQty * MUTATION_LIMITS.giantYieldMultiplier),
    )
    room = act(room, { type: 'collect-pasture', animalId }, BASE_TIME + 6000, alice)
    expect(readMutationState(room.players[alice.uid]).pinecones).toBe(
      MUTATION_LIMITS.giantCollectPinecones,
    )

    const readyHarvest = stockOf(room, alice.uid).animals[0]
    readyHarvest.cyclesDone = ANIMAL_CATALOG.cow.maxCycles
    readyHarvest.readyBatches = 0
    const coinsBefore = room.players[alice.uid].coins
    room = act(room, { type: 'harvest-animal', animalId }, BASE_TIME + 48 * 3_600_000, alice)
    expect(room.players[alice.uid].coins).toBe(
      coinsBefore +
        Math.round(
          ANIMAL_CATALOG.cow.wholeHarvestCoins * MUTATION_LIMITS.giantWholeHarvestMultiplier,
        ),
    )
    expect(readMutationState(room.players[alice.uid]).pinecones).toBe(
      MUTATION_LIMITS.giantCollectPinecones + MUTATION_LIMITS.giantWholeHarvestPinecones,
    )
  })

  test('enforces daily 10/day friend blessing limit and resets next UTC day', () => {
    let room = establishedRoom()
    room = act(room, { type: 'buy-animal', species: 'chicken' }, BASE_TIME, alice)
    const animalId = stockOf(room, alice.uid).animals[0].id
    stockOf(room, bob.uid).mutation = {
      pinecones: 0,
      catalysts: 0,
      giantCharms: 0,
      cropMutatedTotal: 0,
      variantCounts: {},
      dailyBlessDayKey: Math.floor(BASE_TIME / 86_400_000),
      dailyBlessCount: MUTATION_LIMITS.dailyBlessLimit,
    }
    expect(() =>
      act(room, { type: 'pet-friend-animal', ownerId: alice.uid, animalId }, BASE_TIME, bob),
    ).toThrow(/Daily Giant Blessing limit/)
    const nextDay = BASE_TIME + 86_400_000
    const blessed = act(
      room,
      { type: 'pet-friend-animal', ownerId: alice.uid, animalId },
      nextDay,
      bob,
    )
    expect(readMutationState(blessed.players[bob.uid]).dailyBlessCount).toBe(1)
  })
})

describe('mystery rat pinecone shop, legacy compatibility and UI', () => {
  test('trades pinecones for every offer and prioritizes missing workshop seeds', () => {
    let room = establishedRoom()
    room.players[alice.uid].level = 100
    const stock = stockOf(room, alice.uid)
    stock.cropBook = 0
    stock.mutation = {
      pinecones: 50,
      catalysts: 0,
      giantCharms: 0,
      cropMutatedTotal: 0,
      variantCounts: {},
    }
    const picked = pickRareSeedReward(room.players[alice.uid], 'probe')
    expect(CROP_CATALOG[picked].source).toBe('workshop')

    for (const offerId of Object.keys(RAT_SHOP_CATALOG) as (keyof typeof RAT_SHOP_CATALOG)[]) {
      room = act(room, { type: 'buy-rat-offer', offerId }, BASE_TIME, alice)
    }
    const after = readMutationState(room.players[alice.uid])
    expect(after.catalysts).toBe(1)
    expect(after.giantCharms).toBe(1)
    expect(room.players[alice.uid].items.fertilizerFast).toBeGreaterThanOrEqual(3)
    expect(room.players[alice.uid].items.fertilizerInstant).toBeGreaterThanOrEqual(1)
    const totalRareSeeds = CROP_IDS.reduce(
      (sum, id) =>
        sum + (CROP_CATALOG[id].source === 'workshop' ? room.players[alice.uid].seeds[id] : 0),
      0,
    )
    expect(totalRareSeeds).toBeGreaterThanOrEqual(1)

    stockOf(room, alice.uid).mutation!.pinecones = 0
    expect(() =>
      act(room, { type: 'buy-rat-offer', offerId: 'catalyst' }, BASE_TIME, alice),
    ).toThrow(/Need 4 pinecones/)
  })

  test('preserves legacy saves without mutation fields and partitions friend blessings cleanly', () => {
    const room = establishedRoom()
    delete room.players[alice.uid].production?.mutation
    const normalized = normalizeRoomState(room, alice.uid, BASE_TIME)
    expect(FarmRoomStateSchema.safeParse(normalized).success).toBe(true)

    const withChicken = act(room, { type: 'buy-animal', species: 'chicken' }, BASE_TIME, alice)
    const animalId = stockOf(withChicken, alice.uid).animals[0].id
    const action = { type: 'pet-friend-animal', ownerId: alice.uid, animalId } as const
    expect(farmActionUids(bob.uid, action)).toEqual([bob.uid, alice.uid])

    const parts = new Map<string, FarmPart>([
      [toPartKey(alice.uid), splitFarmPart(withChicken.players[alice.uid]).state],
      [toPartKey(bob.uid), splitFarmPart(withChicken.players[bob.uid]).state],
    ])
    const board: FarmBoard = {
      seats: { [alice.uid]: 0, [bob.uid]: 1 },
      nextSeat: 2,
    }
    const view: RoomView<FarmBoard, FarmPart> = {
      board,
      part: (key) => parts.get(key) ?? null,
      balance: (uid, tokenId) =>
        tokenId === FARM_TOKEN_IDS.coins ? withChicken.players[uid].coins : 0,
    }
    const { patch } = partitionFarmTransition(view, action, { player: bob, now: BASE_TIME })
    expect(patch.parts?.has(toPartKey(alice.uid))).toBe(true)
    expect(patch.parts?.has(toPartKey(bob.uid))).toBe(true)
  })

  test('renders weather pill and rat shop modal cleanly in English and Traditional Chinese', () => {
    const room = establishedRoom()
    for (const locale of ['en', 'tc'] as const) {
      const overlay = overlayFor(room, { panel: 'rat-shop', locale, now: BASE_TIME })
      const modal = renderFarm(locale, createElement(FarmRatShopModal, { overlay }))
      expect(modal.html).not.toMatch(/NaN|undefined/)
      expect(modal.html).toContain('farm-weather-hero')
      const hud = renderFarm(
        locale,
        createElement(FarmHudBar, {
          myFarm: overlay.myFarm,
          viewedFarm: overlay.viewedFarm,
          ownerName: alice.displayName,
          isOwnFarm: true,
          now: BASE_TIME,
          onOpenMenu: () => {},
          onOpenWeather: () => {},
        }),
      )
      expect(hud.html).toContain('farm-weather-pill')
      expect(hud.html).not.toMatch(/NaN|undefined/)
    }
  })
})
