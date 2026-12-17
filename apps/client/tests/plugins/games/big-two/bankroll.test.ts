import { describe, expect, it } from 'vitest'
import { SERVER_TIME, type DataPort, type DataTransaction, type GameRoomDoc } from '@/kernel/sdk.ts'
import { BIG_TWO_PLUGIN_ID } from '@/plugins/games/big-two/model/constants.ts'
import { readTable } from '@/plugins/games/big-two/model/table.dto.ts'
import {
  openTable,
  sitDown,
  endRoom,
  tableReserves,
} from '@/plugins/games/big-two/model/table.reducer.ts'
import { Bankroll, readFarmCoins } from '@/plugins/games/big-two/session/bankroll.service.ts'
import {
  createKeyStore,
  type StorageLike,
} from '@/plugins/games/big-two/session/key-store.helper.ts'
import { actor, seededRandom } from './big-two.fixture.ts'

type Docs = Map<string, Record<string, unknown>>

const deepMerge = (target: Record<string, unknown>, patch: Record<string, unknown>) => {
  const next: Record<string, unknown> = { ...target }
  for (const [key, value] of Object.entries(patch)) {
    const current = next[key]
    next[key] =
      value && typeof value === 'object' && current && typeof current === 'object'
        ? deepMerge(current as Record<string, unknown>, value as Record<string, unknown>)
        : value
  }
  return next
}

const resolveTime = (value: unknown): unknown => {
  if (value === SERVER_TIME) return 1
  if (Array.isArray(value)) return value.map(resolveTime)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolveTime(item)]))
  }
  return value
}

const fakeData = (docs: Docs): DataPort => {
  const transaction = (staged: Docs): DataTransaction => ({
    get: async (ref) => (staged.get(ref.id) as never) ?? null,
    set: (ref, data) => void staged.set(ref.id, resolveTime(data) as Record<string, unknown>),
    merge: (ref, data) =>
      void staged.set(
        ref.id,
        deepMerge(staged.get(ref.id) ?? {}, resolveTime(data) as Record<string, unknown>),
      ),
  })
  return {
    transact: async (run) => {
      const staged: Docs = new Map(docs)
      const result = await run(transaction(staged))
      staged.forEach((value, key) => docs.set(key, value))
      return result
    },
  } as DataPort
}

const farmDoc = (players: Record<string, Record<string, unknown>>): GameRoomDoc => ({
  gameId: 'qq-farm',
  roomId: 'team-farm',
  schemaVersion: 1,
  revision: 7,
  updatedAt: 1,
  updatedBy: 'someone',
  state: { players },
})

const tableKey = `${BIG_TWO_PLUGIN_ID}__table-1`

const setup = (coins: number) => {
  const docs: Docs = new Map()
  docs.set(
    'qq-farm__team-farm',
    farmDoc({ alice: { uid: 'alice', coins, xp: 9 }, bob: { uid: 'bob', coins: 300 } }),
  )
  const bankroll = new Bankroll(fakeData(docs), { uid: 'alice', name: 'Alice' }, () => 5_000)
  const farm = () => docs.get('qq-farm__team-farm') as GameRoomDoc
  const tableDoc = () => docs.get(tableKey) as GameRoomDoc | undefined
  const table = () => {
    const state = tableDoc()?.state
    return state ? readTable(state) : null
  }
  return { docs, bankroll, farm, tableDoc, table }
}

const openOptions = { name: 'Lunch', pointValue: 10, buyIn: 520 }

describe('big two bankroll', () => {
  it('moves farm coins into the table stack and back on leave', async () => {
    const { bankroll, farm, table, tableDoc } = setup(1_000)
    await bankroll.open('table-1', openOptions)
    expect(readFarmCoins(farm().state, 'alice')).toBe(480)
    expect(readFarmCoins(farm().state, 'bob')).toBe(300)
    expect((farm().state.players as Record<string, { xp?: number }>).alice.xp).toBe(9)
    expect(farm().revision).toBe(8)
    expect(tableDoc()?.revision).toBe(1)
    expect(table()?.seats[0]?.stack).toBe(520)
    expect(table()?.pointValue).toBe(10)
    expect(tableReserves(table())).toBe(520)
    await bankroll.topUp('table-1', 100)
    expect(table()?.seats[0]?.stack).toBe(620)
    expect(readFarmCoins(farm().state, 'alice')).toBe(380)
    expect(tableReserves(table())).toBe(620)
    await bankroll.leave('table-1')
    expect(readFarmCoins(farm().state, 'alice')).toBe(1_000)
    expect(table()?.hostUid).toBeNull()
    expect(tableReserves(table())).toBe(0)
  })

  it('rejects buy-ins and top-ups that exceed my farm coins without writing', async () => {
    const { bankroll, farm, tableDoc } = setup(519)
    await expect(bankroll.open('table-1', openOptions)).rejects.toThrow(/only have 519/)
    expect(readFarmCoins(farm().state, 'alice')).toBe(519)
    expect(tableDoc()).toBeUndefined()
    const rich = setup(1_000)
    await rich.bankroll.open('table-1', openOptions)
    const before = rich.tableDoc()?.revision
    const balance = readFarmCoins(rich.farm().state, 'alice')
    await expect(rich.bankroll.topUp('table-1', 999)).rejects.toThrow(/only have/)
    expect(rich.tableDoc()?.revision).toBe(before)
    expect(readFarmCoins(rich.farm().state, 'alice')).toBe(balance)
  })

  it('asks players without a farm to open the Farm first', async () => {
    const docs: Docs = new Map()
    const bankroll = new Bankroll(fakeData(docs), { uid: 'zed', name: 'Zed' }, () => 1)
    await expect(bankroll.open('table-1', openOptions)).rejects.toThrow(/Open the Farm/)
    docs.set('qq-farm__team-farm', farmDoc({ alice: { coins: 5 } }))
    await expect(bankroll.open('table-1', openOptions)).rejects.toThrow(/Open the Farm/)
  })

  it('collects only my unclaimed coins after a room ends, once', async () => {
    const { docs, bankroll, farm } = setup(1_000)
    let table = openTable(null, { name: 'Lunch', pointValue: 10 }, actor('alice'))
    table = sitDown(table, { seat: 0, buyIn: 520 }, actor('alice'))
    table = sitDown(table, { seat: 1, buyIn: 800 }, actor('bob'))
    const ended = endRoom(table, actor('alice'))
    docs.set(tableKey, {
      gameId: BIG_TWO_PLUGIN_ID,
      roomId: 'table-1',
      schemaVersion: 1,
      revision: 2,
      updatedAt: 1,
      updatedBy: 'alice',
      state: ended as unknown as Record<string, unknown>,
    })
    await bankroll.collect('table-1')
    expect(readFarmCoins(farm().state, 'alice')).toBe(1_520)
    expect(readFarmCoins(farm().state, 'bob')).toBe(300)
    const after = readTable(docs.get(tableKey)?.state)
    expect(after?.unclaimed).toEqual([{ uid: 'bob', name: 'BOB', amount: 800 }])
    await expect(bankroll.collect('table-1')).rejects.toThrow(/no coins to collect/)
    expect(readFarmCoins(farm().state, 'alice')).toBe(1_520)
  })

  it('reads farm coins defensively from older or damaged saves', () => {
    expect(readFarmCoins(null, 'alice')).toBeNull()
    expect(readFarmCoins({ players: { alice: { coins: -1 } } }, 'alice')).toBeNull()
    expect(readFarmCoins({ players: { alice: { coins: 0 } } }, 'alice')).toBe(0)
  })
})

describe('big two key store', () => {
  const memoryStorage = (): StorageLike & { data: Map<string, string> } => {
    const data = new Map<string, string>()
    return {
      data,
      get length() {
        return data.size
      },
      key: (index) => [...data.keys()][index] ?? null,
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
      removeItem: (key) => void data.delete(key),
    }
  }

  it('keeps the same key across reloads and prunes old games', () => {
    const storage = memoryStorage()
    const first = createKeyStore(seededRandom(1), storage)
    const key = first.ensure('table-1', 1)
    const reloaded = createKeyStore(seededRandom(2), storage)
    expect(reloaded.get('table-1', 1)).toBe(key)
    expect(reloaded.get('table-1', 2)).toBeNull()
    for (let game = 2; game <= 8; game += 1) reloaded.ensure('table-1', game)
    expect(reloaded.get('table-1', 1)).toBe(key)
    expect(storage.data.has('big-two:key:table-1:1')).toBe(false)
  })

  it('still works in memory when storage is blocked', () => {
    const blocked: StorageLike = {
      length: 0,
      key: () => null,
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => undefined,
    }
    const store = createKeyStore(seededRandom(3), blocked)
    const key = store.ensure('table-2', 4)
    expect(store.get('table-2', 4)).toBe(key)
    expect(createKeyStore(seededRandom(3), null).get('table-2', 4)).toBeNull()
  })
})
