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
  nullValue?: null | 'NULL_VALUE'
  timestampValue?: string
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
  if (value.nullValue === null || value.nullValue === 'NULL_VALUE') return null
  if (value.timestampValue !== undefined) {
    const time = Date.parse(value.timestampValue)
    if (!Number.isFinite(time)) throw new Error('Invalid emulator timestamp')
    return time
  }
  if (value.arrayValue) return (value.arrayValue.values ?? []).map(decode)
  if (value.mapValue)
    return Object.fromEntries(
      Object.entries(value.mapValue.fields ?? {}).map(([key, item]) => [key, decode(item)]),
    )
  throw new Error('Unsupported emulator value')
}

const farmStorage = (request: APIRequestContext, host: string, projectId: string) => {
  const base = `http://${host}/v1/projects/${projectId}/databases/(default)/documents/gameRooms/qq-farm__team-farm`
  const boardUrl = `${base}__parts`
  const headers = { Authorization: 'Bearer owner' }
  const readDocument = async (url: string): Promise<JsonObject | null> => {
    const response = await request.get(url, { headers })
    if (response.status() === 404) return null
    expect(response.ok(), await response.text()).toBe(true)
    const document = (await response.json()) as { fields: Record<string, FireValue> }
    return Object.fromEntries(
      Object.entries(document.fields).map(([key, value]) => [key, decode(value)]),
    )
  }
  const writeDocument = async (url: string, value: JsonObject) => {
    const response = await request.patch(url, {
      headers,
      data: {
        fields: Object.fromEntries(
          Object.entries(value).map(([key, field]) => [key, encode(field)]),
        ),
      },
    })
    expect(response.ok(), await response.text()).toBe(true)
  }
  const players = async (): Promise<JsonObject> => {
    const legacy = await readDocument(base)
    const all = legacy ? structuredClone(record(record(legacy.state).players)) : {}
    const response = await request.get(`${boardUrl}/parts?pageSize=100`, { headers })
    expect(response.ok(), await response.text()).toBe(true)
    const result = (await response.json()) as {
      documents?: { fields: Record<string, FireValue> }[]
    }
    for (const document of result.documents ?? []) {
      const part = record(decode(document.fields.state))
      const balances = record(decode(document.fields.balances))
      all[String(part.uid)] = {
        ...part,
        coins: balances['qq-farm.coins'],
        vouchers: balances['qq-farm.t3-vouchers'],
      }
    }
    return all
  }
  const write = async (uid: string, farm: JsonObject): Promise<void> => {
    const board = await readDocument(boardUrl)
    if (!board) throw new Error('Open the Farm before editing its fixture.')
    const existing = await readDocument(`${boardUrl}/parts/${uid}`)
    const { coins, vouchers, ...part } = farm
    await writeDocument(`${boardUrl}/parts/${uid}`, {
      gameId: 'qq-farm',
      roomId: 'team-farm',
      schemaVersion: 1,
      revision: Number(existing?.revision ?? 0) + 1,
      updatedAt: Date.now(),
      updatedBy: uid,
      partKey: uid,
      state: part,
      balances: { 'qq-farm.coins': coins, 'qq-farm.t3-vouchers': vouchers },
    })
    const state = record(board.state)
    const seats = record(state.seats)
    const partKeys = Array.isArray(board.partKeys) ? board.partKeys : []
    if (seats[uid] !== farm.seat || !partKeys.includes(uid)) {
      seats[uid] = farm.seat
      state.nextSeat = Math.max(-1, ...Object.values(seats).map(Number)) + 1
      board.partKeys = [...new Set([...partKeys, uid])]
      board.revision = Number(board.revision) + 1
      board.updatedAt = Date.now()
      await writeDocument(boardUrl, board)
    }
  }
  const remove = async (uid: string): Promise<void> => {
    const response = await request.delete(`${boardUrl}/parts/${uid}`, { headers })
    expect(response.ok(), await response.text()).toBe(true)
    const board = await readDocument(boardUrl)
    if (!board) return
    const state = record(board.state)
    const seats = record(state.seats)
    delete seats[uid]
    state.nextSeat = Math.max(-1, ...Object.values(seats).map(Number)) + 1
    board.partKeys = Array.isArray(board.partKeys)
      ? board.partKeys.filter((key) => key !== uid)
      : []
    board.revision = Number(board.revision) + 1
    board.updatedAt = Date.now()
    await writeDocument(boardUrl, board)
  }
  const revisions = async (uid: string) => {
    const board = await readDocument(boardUrl)
    const part = await readDocument(`${boardUrl}/parts/${uid}`)
    return { board: Number(board?.revision ?? 0), part: Number(part?.revision ?? 0) }
  }
  return { players, write, remove, revisions }
}

const farmFixture = async (request: APIRequestContext, name: string) => {
  expect(process.env.GCLOUD_PROJECT ?? 'demo-t3-gather').toBe('demo-t3-gather')
  const host = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
  const address = new URL(`http://${host}`)
  expect(['127.0.0.1', 'localhost']).toContain(address.hostname)
  expect(Number(address.port)).toBeGreaterThan(0)
  expect(Number(address.port)).toBeLessThanOrEqual(65535)
  expect(address.host).toBe(host)
  const storage = farmStorage(request, host, 'demo-t3-gather')
  const players = storage.players
  const initialPlayers = await players()
  const uid = Object.keys(initialPlayers).find(
    (key) => record(initialPlayers[key]).displayName === name,
  )
  if (!uid) throw new Error(`Farm fixture player missing: ${name}`)
  const original = structuredClone(record(initialPlayers[uid]))
  const write = (farm: JsonObject) => storage.write(uid, farm)
  const read = async () => record((await players())[uid])
  return {
    uid,
    read,
    revision: () => storage.revisions(uid),
    update: async (mutate: (farm: JsonObject) => void) => {
      const farm = await read()
      mutate(farm)
      await write(farm)
    },
    restore: async () => write(original),
  }
}
const TOP_LEVEL = 55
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
const animalBookIds = [
  ...animalIds,
  'penguin',
  'turkey',
  'squirrel',
  'flamingo',
  'horse',
  'elephant',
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
  'pine-cone',
  'flamingo-feather',
  'horsehair',
  'forage-basket',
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
  farm.level = TOP_LEVEL
  farm.xp = 0
  farm.pastureProgress = { level: TOP_LEVEL, xp: 0 }
  farm.workshopProgress = { level: TOP_LEVEL, xp: 0 }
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
      placedAt: now - 3 * 86_400_000,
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
export {
  farmStorage,
  farmFixture,
  record,
  objects,
  encode,
  decode,
  establishFarm,
  populateFarm,
  animalIds,
  animalBookIds,
  fishIds,
}
export type { JsonObject, JsonValue }
