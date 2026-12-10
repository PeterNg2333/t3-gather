import { farmFixture, record, objects } from '#e2e/support/farm-fixture.ts'
import type { JsonObject, JsonValue } from '#e2e/support/farm-fixture.ts'

const animalIds = [
  'chicken',
  'rabbit',
  'duck',
  'goose',
  'peacock',
  'swan',
  'cow',
  'sheep',
  'pig',
  'goat',
  'alpaca',
  'deer',
] as const
const byproductIds = [
  'egg',
  'rabbit-fur',
  'duck-egg',
  'down-feather',
  'peacock-plume',
  'golden-egg',
  'milk',
  'wool',
  'truffle',
  'goat-milk',
  'alpaca-fleece',
  'antler-velvet',
] as const
const fishIds = ['carp', 'trout', 'koi', 'crab', 'salmon', 'arowana'] as const
const productionFixture = (now: number): JsonObject => ({
  cow: false,
  cat: false,
  fedUntil: 0,
  milkReadyAt: 0,
  milk: 100,
  catPettedAt: 0,
  workshop: 0,
  job: null,
  products: {
    cream: 100,
    jam: 100,
    bouquet: 100,
    'cheese-cake': 100,
    'knit-scarf': 100,
    'truffle-pasta': 100,
    'royal-feast': 100,
  },
  fish: Object.fromEntries(fishIds.map((id) => [id, 100])),
  fishBook: 0,
  casts: 0,
  nextFishingAt: 0,
  decorations: [],
  nestLevel: 1,
  penLevel: 1,
  fodder: 40,
  fodderUsed: 0,
  troughUpdatedAt: now,
  poop: 100,
  poopClearedAt: now,
  mosquitoClearedAt: now,
  animals: [],
  animalSeq: 0,
  byproducts: Object.fromEntries(byproductIds.map((id) => [id, 100])),
  machines: [],
  orderGenerations: [0, 0, 0],
  ordersDayKey: Math.floor(now / 86_400_000),
  ordersCompletedToday: 0,
  orderRefreshAt: 0,
  pondLevel: 1,
  pondSlots: [],
  cropBook: 0,
  animalBook: 0,
  recipeBook: 0,
})
const establishFarm = (farm: JsonObject, now = Date.now()): void => {
  farm.level = 30
  farm.xp = 0
  farm.pastureProgress = { level: 30, xp: 0 }
  farm.workshopProgress = { level: 30, xp: 0 }
  farm.coins = 1_000_000
  farm.vouchers = 10000
  farm.barn = Object.fromEntries(Object.keys(record(farm.barn)).map((id) => [id, 100]))
  farm.seeds = Object.fromEntries(Object.keys(record(farm.seeds)).map((id) => [id, 10]))
  farm.items = { fertilizerNormal: 0, fertilizerFast: 0, fertilizerInstant: 0, dogFood: 0 }
  farm.dog = { breed: 'none', fedUntil: 0 }
  farm.production = productionFixture(now)
}
const populateFarm = (farm: JsonObject, now = Date.now()): void => {
  establishFarm(farm, now)
  const stock = record(farm.production)
  Object.assign(stock, {
    cat: true,
    nestLevel: 3,
    penLevel: 3,
    fodder: 950,
    workshop: 6,
    pondLevel: 3,
    animals: animalIds.map((species, index) => ({
      id: `visual-${species}`,
      species,
      enclosure: index < 6 ? 'nest' : 'pen',
      placedAt: now - 3_600_000,
      lastProducedAt: now,
      cyclesDone: 1,
      readyBatches: 1,
      stolenBySeats: 0,
      fedMs: 0,
      stolenCount: 0,
    })),
    machines: ['craft-fert-normal', 'seed-crystal-berry', 'cream', 'jam', 'bouquet'].map(
      (recipeId, slot) => ({ slot, recipeId, readyAt: now + (slot % 2 ? -1000 : 600000) }),
    ),
    pondSlots: fishIds.map((fishId, slot) => ({
      slot,
      fishId,
      placedAt: now - 86_400_000,
      stolenCount: 0,
      stolenBySeats: 0,
    })),
  })
  for (const [index, plot] of objects(farm.plots).entries()) {
    Object.assign(plot, {
      unlocked: true,
      soil: ['ordinary', 'red', 'black', 'gold'][index % 4],
      cropId: ['radish', 'fodder', 'strawberry', 'blueberry', 'grape', 'peach'][index % 6],
      plantedAt: now - (index % 3 === 0 ? 3_600_000 : 120_000),
      withered: false,
    })
  }
}
export { farmFixture, record, objects, establishFarm, populateFarm, animalIds, fishIds }
export type { JsonObject, JsonValue }
