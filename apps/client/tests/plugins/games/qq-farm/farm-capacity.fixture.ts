import { ROOM_LIMITS, PROGRESSION_CONFIG } from '@/plugins/games/qq-farm/model/constants.ts'
import {
  ANIMAL_CATALOG,
  ANIMAL_IDS,
  BYPRODUCT_IDS,
} from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { FISH_IDS } from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import { createProduction } from '@/plugins/games/qq-farm/model/production.catalog.ts'
import { migrateProduction } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { createNewPlayerFarm } from '@/plugins/games/qq-farm/model/state.helper.ts'
import { DECORATION_IDS } from '@/plugins/games/qq-farm/model/decorations.catalog.ts'
import { PRODUCT_IDS, RECIPE_IDS } from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import { CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import type { FarmRoomState, PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'
import { BASE_TIME } from './farm.fixture.ts'
import { appendLog } from '@/plugins/games/qq-farm/actions/ledger.helper.ts'

const maxedPlayer = (seat: number): PlayerFarm => {
  const uid = 'player-' + String(seat).padStart(21, '0')
  const farm = createNewPlayerFarm(uid, 'Farmer ' + seat, seat, BASE_TIME)
  farm.level = 100
  const training = { dayKey: 20_000, count: 3, lastAt: BASE_TIME, sessionXp: 3202 }
  farm.pastureProgress = { level: 100, xp: 40031, training: { ...training } }
  farm.workshopProgress = { level: 100, xp: 40031, training: { ...training } }
  farm.coins = 10_000_000
  farm.trainingCredit = 1
  farm.vouchers = 1_000_000
  farm.xp = 1759
  farm.dog = {
    breed: 'panda-guard',
    fedUntil: BASE_TIME + 72 * 3_600_000,
    ownedBreeds: [
      'shiba',
      'spotted',
      'dachshund',
      'husky',
      'shepherd',
      'bulldog',
      'mastiff',
      'panda-guard',
    ],
  }
  for (const id of CROP_IDS) farm.seeds[id] = farm.barn[id] = 999
  farm.items = { fertilizerNormal: 999, fertilizerFast: 999, fertilizerInstant: 999, dogFood: 999 }
  farm.dailyHelps = { dayKey: 19675, count: 150 }
  farm.t3Time = {
    lastHeartbeatAt: BASE_TIME,
    accruedMs: 35999,
    dailyEarned: 1200,
    dailyDayKey: '2023-11-14',
  }
  for (const plot of farm.plots)
    Object.assign(plot, {
      unlocked: true,
      soil: 'sapphire',
      cropId: 'treasure-bowl',
      season: 4,
      plantedAt: BASE_TIME,
      timingVersion: 2,
      reducedMs: 1_000_000,
      normalFertUsed: true,
      wateredAt: BASE_TIME,
      naturalWeedCleared: true,
      naturalPestCleared: true,
      sabotageWeeds: 3,
      sabotagePests: 3,
      sabotagedBySeats: 2 ** 50 - 1,
      stolenCount: 10,
      stolenBySeats: 2 ** 50 - 1,
    })
  const stock = (farm.production = migrateProduction(createProduction(), BASE_TIME))
  Object.assign(stock, {
    cow: true,
    cat: true,
    nestLevel: 9,
    penLevel: 9,
    fodder: 1000,
    poop: 999,
    animalSeq: 999999,
    workshop: 8,
    pondLevel: 6,
    ordersCompletedToday: 10,
    orderRefreshAt: BASE_TIME,
    cropBook: 2 ** CROP_IDS.length - 1,
    animalBook: 2 ** ANIMAL_IDS.length - 1,
    fishBook: 2 ** FISH_IDS.length - 1,
    recipeBook: 2 ** RECIPE_IDS.length - 1,
    bookRewards: 15,
    milk: 999,
    casts: 1_000_000,
  })
  stock.decorations = [...DECORATION_IDS]
  stock.animals = ANIMAL_IDS.map((species, index) => ({
    id: 'a-' + (999976 + index),
    species,
    enclosure: ANIMAL_CATALOG[species].enclosure,
    placedAt: BASE_TIME,
    timingVersion: 2 as const,
    lastProducedAt: BASE_TIME,
    cyclesDone: ANIMAL_CATALOG[species].maxCycles,
    readyBatches: ANIMAL_CATALOG[species].maxCycles,
    stolenBySeats: 2 ** 50 - 1,
    fedMs: 0,
    stolenCount: ANIMAL_CATALOG[species].maxCycles,
  }))
  stock.byproducts = Object.fromEntries(BYPRODUCT_IDS.map((id) => [id, 999]))
  for (const id of PRODUCT_IDS) stock.products[id] = 999
  for (const id of FISH_IDS) stock.fish[id] = 999
  stock.machines = Array.from({ length: 8 }, (_, slot) => ({
    slot,
    recipeId: RECIPE_IDS[slot],
    readyAt: BASE_TIME + 3_600_000,
  }))
  stock.pondSlots = FISH_IDS.slice(0, 12).map((fishId, slot) => ({
    slot,
    fishId,
    placedAt: BASE_TIME,
    timingVersion: 2 as const,
    stolenCount: 2,
    stolenBySeats: 2 ** 50 - 1,
  }))
  stock.orderGenerations = [999999, 999999, 999999]
  stock.checkIn = { lastDayKey: 19675, streak: 7 }
  stock.dailyQuests = {
    dayKey: 19675,
    harvested: 999999,
    cared: 999999,
    crafted: 999999,
    claimedMask: 7,
    pastureCollected: 999999,
    hazardsCleared: 999999,
    ordersCompleted: 10,
    helped: 150,
    helpedBySeats: 2 ** 50 - 1,
  }
  for (let index = 0; index < PROGRESSION_CONFIG.maxActivityLogEntries; index++)
    appendLog(
      farm,
      BASE_TIME,
      'harvest',
      { uid, displayName: farm.displayName, avatar: { presetId: 'default' } },
      'Harvested 64 Golden Lotus (Season 4/4), earning 225 XP.',
    )
  farm.social = { visits: 1_000_000_000, seenVisits: 999999999, lastSeenAt: BASE_TIME }
  return farm
}
const maxedRoom = (): FarmRoomState => ({
  schemaVersion: 1,
  players: Object.fromEntries(
    Array.from({ length: ROOM_LIMITS.maxPlayers }, (_, seat) => {
      const farm = maxedPlayer(seat)
      return [farm.uid, farm]
    }),
  ),
})
export { maxedPlayer, maxedRoom }
