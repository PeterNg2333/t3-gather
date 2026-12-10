import { expect, type APIRequestContext } from '@playwright/test'

type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject
interface JsonObject {
  [key: string]: JsonValue
}
interface FireValue {
  integerValue?: string
  doubleValue?: number
  stringValue?: string
  booleanValue?: boolean
  nullValue?: null
  mapValue?: { fields?: Record<string, FireValue> }
  arrayValue?: { values?: FireValue[] }
}
const record = (value: JsonValue | undefined): JsonObject => {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Expected object')
  return value
}
const objects = (value: JsonValue | undefined): JsonObject[] => {
  if (!Array.isArray(value)) throw new Error('Expected array')
  return value.map(record)
}
const encode = (value: JsonValue): FireValue => {
  if (value === null) return { nullValue: null }
  if (typeof value === 'number')
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value }
  if (typeof value === 'string') return { stringValue: value }
  if (typeof value === 'boolean') return { booleanValue: value }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } }
  return {
    mapValue: {
      fields: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)])),
    },
  }
}
const decode = (value: FireValue): JsonValue => {
  if (value.integerValue !== undefined) return Number(value.integerValue)
  if (value.doubleValue !== undefined) return value.doubleValue
  if (value.stringValue !== undefined) return value.stringValue
  if (value.booleanValue !== undefined) return value.booleanValue
  if (value.nullValue === null) return null
  if (value.arrayValue) return (value.arrayValue.values ?? []).map(decode)
  if (value.mapValue)
    return Object.fromEntries(
      Object.entries(value.mapValue.fields ?? {}).map(([key, item]) => [key, decode(item)]),
    )
  throw new Error('Unsupported emulator value')
}
const farmFixture = async (request: APIRequestContext, name: string) => {
  expect(process.env.GCLOUD_PROJECT ?? 'demo-t3-gather').toBe('demo-t3-gather')
  const host = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
  const address = new URL(`http://${host}`)
  expect(['127.0.0.1', 'localhost']).toContain(address.hostname)
  expect(Number(address.port)).toBeGreaterThan(0)
  expect(Number(address.port)).toBeLessThanOrEqual(65535)
  expect(address.host).toBe(host)
  const url = `http://${host}/v1/projects/demo-t3-gather/databases/(default)/documents/gameRooms/qq-farm__team-farm`
  const headers = { Authorization: 'Bearer owner' }
  const players = async () => {
    const response = await request.get(url, { headers })
    expect(response.ok(), await response.text()).toBe(true)
    const document = (await response.json()) as { fields: Record<string, FireValue> }
    return record(record(decode(document.fields.state)).players)
  }
  const initialPlayers = await players()
  const uid = Object.keys(initialPlayers).find(
    (key) => record(initialPlayers[key]).displayName === name,
  )
  if (!uid) throw new Error(`Farm fixture player missing: ${name}`)
  const original = structuredClone(record(initialPlayers[uid]))
  const write = async (farm: JsonObject) => {
    const response = await request.patch(
      `${url}?updateMask.fieldPaths=${encodeURIComponent(`state.players.\`${uid}\``)}`,
      {
        headers,
        data: { fields: { state: encode({ players: { [uid]: farm } }) } },
      },
    )
    expect(response.ok(), await response.text()).toBe(true)
  }
  const read = async () => record((await players())[uid])
  return {
    uid,
    read,
    revision: async () => {
      const response = await request.get(url, { headers })
      expect(response.ok(), await response.text()).toBe(true)
      const document = (await response.json()) as { fields: Record<string, FireValue> }
      const revision = decode(document.fields.revision)
      if (typeof revision !== 'number') throw new Error('Expected room revision')
      return revision
    },
    update: async (mutate: (farm: JsonObject) => void) => {
      const farm = await read()
      mutate(farm)
      await write(farm)
    },
    restore: async () => write(original),
  }
}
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
