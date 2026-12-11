import { describe, expect, it, vi } from 'vitest'
import type { PartitionedRoom, RoomPatch, RoomTurnOptions } from '@/kernel/sdk.ts'
import { Bankroll } from '@/plugins/games/texas-holdem/session/bankroll.service.ts'
import {
  FARM_COINS,
  type HoldemBoard,
  type HoldemPart,
} from '@/plugins/games/texas-holdem/model/sync.dto.ts'
import {
  createKeyStore,
  type StorageLike,
} from '@/plugins/games/texas-holdem/session/key-store.helper.ts'
import { seatedTable, seededRandom } from './holdem.fixture.ts'

const setup = (coins: number | null) => {
  const balances = new Map<string, number | null>([
    ['alice', coins],
    ['bob', 300],
  ])
  const boards = new Map<string, HoldemBoard>()
  const commits: { roomId: string; patch: RoomPatch<HoldemBoard, HoldemPart> }[] = []
  const requests: { roomId: string; options: RoomTurnOptions | undefined }[] = []
  const open = vi.fn((roomId: string): PartitionedRoom<HoldemBoard, HoldemPart> => ({
    watchBoard: () => () => {},
    watchPart: () => () => {},
    watchBalance: () => () => {},
    transact: async (keys, change, options) => {
      expect(keys).toEqual([])
      requests.push({ roomId, options })
      const patch = change(
        {
          board: boards.get(roomId) ?? { table: null },
          part: () => null,
          balance: (ownerUid, tokenId) =>
            tokenId === FARM_COINS ? (balances.get(ownerUid) ?? null) : null,
        },
        {
          player: { uid: 'alice', displayName: 'Alice', avatar: { presetId: 'default' } },
          now: 5_000,
        },
      )
      const staged = new Map(balances)
      for (const token of patch.tokens ?? []) {
        const current = staged.get(token.ownerUid)
        if (current === null || current === undefined) throw new Error('missing balance')
        staged.set(token.ownerUid, current + token.delta)
      }
      if (patch.board) boards.set(roomId, patch.board)
      for (const [uid, balance] of staged) balances.set(uid, balance)
      commits.push({ roomId, patch })
    },
  }))
  const rooms: ConstructorParameters<typeof Bankroll>[0] = { open, watch: () => () => {} }
  const bankroll = new Bankroll(rooms, { uid: 'alice', name: 'Alice' })
  return { balances, boards, bankroll, open, commits, requests }
}

const options = { name: 'Fun', blinds: { small: 5, big: 10 }, seat: 0, buyIn: 400 }

describe('texas holdem bankroll', () => {
  it('moves the declared token into the selected table and back without changing another player', async () => {
    const { bankroll, balances, boards, commits, requests, open } = setup(1_000)
    await bankroll.open('table-1', options)
    expect(open).toHaveBeenLastCalledWith('table-1')
    expect(balances.get('alice')).toBe(600)
    expect(balances.get('bob')).toBe(300)
    expect(boards.get('table-1')?.table?.seats[0]?.stack).toBe(400)
    expect(boards.get('table-1')?.table?.updatedAt).toBe(5_000)
    expect(requests[0]).toEqual({
      roomId: 'table-1',
      options: { tokens: [{ ownerUid: 'alice', tokenId: FARM_COINS }] },
    })
    expect(commits[0].patch.tokens).toEqual([
      { ownerUid: 'alice', tokenId: FARM_COINS, delta: -400, reason: 'table transfer' },
    ])
    await bankroll.leave('table-1')
    expect(balances.get('alice')).toBe(1_000)
    expect(balances.get('bob')).toBe(300)
    expect(boards.get('table-1')?.table?.hostUid).toBeNull()
    expect(commits[1].patch.tokens?.[0].delta).toBe(400)
    expect(commits).toHaveLength(2)
  })

  it('rejects buy-ins above my farm coins and writes nothing', async () => {
    const { bankroll, balances, boards, commits } = setup(399)
    await expect(bankroll.open('table-1', options)).rejects.toThrow(/only have 399/)
    expect(balances.get('alice')).toBe(399)
    expect(balances.get('bob')).toBe(300)
    expect(boards.size).toBe(0)
    expect(commits).toEqual([])
  })

  it('asks players without an initialized balance to open the farm first and writes nothing', async () => {
    const { bankroll, balances, boards, commits } = setup(null)
    await expect(bankroll.open('table-1', options)).rejects.toThrow(/Open the Farm/)
    expect(balances.get('alice')).toBeNull()
    expect(balances.get('bob')).toBe(300)
    expect(boards.size).toBe(0)
    expect(commits).toEqual([])
  })

  it('distinguishes an initialized zero balance from a missing farm', async () => {
    const { bankroll, balances, boards, commits } = setup(0)
    await expect(bankroll.open('table-1', options)).rejects.toThrow('You only have 0 farm coins.')
    expect(balances.get('alice')).toBe(0)
    expect(boards.size).toBe(0)
    expect(commits).toEqual([])
  })

  it('can sit at an existing table and leaves the table unchanged after a rejected second seat', async () => {
    const { bankroll, balances, boards, commits } = setup(1_000)
    boards.set('table-1', { table: seatedTable({ bob: 300 }) })
    await bankroll.sit('table-1', { seat: 1, buyIn: 400 })
    expect(boards.get('table-1')?.table?.seats[1]?.uid).toBe('alice')
    const before = structuredClone(boards.get('table-1'))
    await expect(bankroll.sit('table-1', { seat: 2, buyIn: 200 })).rejects.toThrow(
      'already have a seat',
    )
    expect(boards.get('table-1')).toEqual(before)
    expect(balances.get('alice')).toBe(600)
    expect(balances.get('bob')).toBe(300)
    expect(commits).toHaveLength(1)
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
