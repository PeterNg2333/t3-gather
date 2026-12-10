import { describe, expect, it } from 'vitest'
import { SERVER_TIME, type DataPort, type DataTransaction, type GameRoomDoc } from '@/kernel/sdk.ts'
import { Bankroll, readFarmCoins } from '@/plugins/games/texas-holdem/session/bankroll.service.ts'
import { readTable } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import {
  createKeyStore,
  type StorageLike,
} from '@/plugins/games/texas-holdem/session/key-store.helper.ts'
import { seededRandom } from './holdem.fixture.ts'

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
  state: { schemaVersion: 1, players },
})

const setup = (coins: number) => {
  const docs: Docs = new Map()
  docs.set(
    'qq-farm__team-farm',
    farmDoc({ alice: { uid: 'alice', coins, xp: 9 }, bob: { uid: 'bob', coins: 300 } }),
  )
  const bankroll = new Bankroll(fakeData(docs), { uid: 'alice', name: 'Alice' }, () => 5_000)
  const farm = () => docs.get('qq-farm__team-farm') as GameRoomDoc
  const table = () => docs.get('texas-holdem__table-1') as GameRoomDoc | undefined
  return { docs, bankroll, farm, table }
}

const options = { name: 'Fun', blinds: { small: 5, big: 10 }, seat: 0, buyIn: 400 }

describe('texas holdem bankroll', () => {
  it('moves coins from the farm into the table and back, touching only my balance', async () => {
    const { bankroll, farm, table } = setup(1_000)
    await bankroll.open('table-1', options)
    expect(readFarmCoins(farm().state, 'alice')).toBe(600)
    expect(readFarmCoins(farm().state, 'bob')).toBe(300)
    expect((farm().state.players as Record<string, { xp?: number }>).alice.xp).toBe(9)
    expect(farm().revision).toBe(8)
    expect(table()?.revision).toBe(1)
    expect(readTable(table()?.state)?.seats[0]?.stack).toBe(400)
    await bankroll.leave('table-1')
    expect(readFarmCoins(farm().state, 'alice')).toBe(1_000)
    expect(readTable(table()?.state)?.hostUid).toBeNull()
    expect(table()?.revision).toBe(2)
  })

  it('rejects buy-ins above my farm coins and writes nothing', async () => {
    const { bankroll, farm, table } = setup(399)
    await expect(bankroll.open('table-1', options)).rejects.toThrow(/only have 399/)
    expect(readFarmCoins(farm().state, 'alice')).toBe(399)
    expect(table()).toBeUndefined()
  })

  it('asks players without a farm to open the farm first', async () => {
    const docs: Docs = new Map()
    const bankroll = new Bankroll(fakeData(docs), { uid: 'zed', name: 'Zed' }, () => 1)
    await expect(bankroll.open('table-1', options)).rejects.toThrow(/Open the Farm/)
    docs.set('qq-farm__team-farm', farmDoc({ alice: { coins: 5 } }))
    await expect(bankroll.open('table-1', options)).rejects.toThrow(/Open the Farm/)
  })

  it('reads farm coins defensively from older or damaged saves', () => {
    expect(readFarmCoins(null, 'alice')).toBeNull()
    expect(readFarmCoins({ players: { alice: { coins: -1 } } }, 'alice')).toBeNull()
    expect(readFarmCoins({ players: { alice: { coins: 0 } } }, 'alice')).toBe(0)
  })
})

describe('texas holdem key store', () => {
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

  it('keeps the same key across reloads and prunes old hands', () => {
    const storage = memoryStorage()
    const first = createKeyStore(seededRandom(1), storage)
    const key = first.ensure('table-1', 1)
    const reloaded = createKeyStore(seededRandom(2), storage)
    expect(reloaded.get('table-1', 1)).toBe(key)
    expect(reloaded.get('table-1', 2)).toBeNull()
    for (let hand = 2; hand <= 8; hand += 1) reloaded.ensure('table-1', hand)
    expect(reloaded.get('table-1', 1)).toBe(key)
    expect(storage.data.has('texas-holdem:key:table-1:1')).toBe(false)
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
