import { describe, expect, it, vi } from 'vitest'
import type { PartitionedRoom, RoomPatch, RoomTurnOptions } from '@/kernel/sdk.ts'
import {
  FARM_COINS,
  tableReserves as readReserves,
  type BigTwoBoard,
  type BigTwoPart,
} from '@/plugins/games/big-two/model/sync.dto.ts'
import {
  endRoom,
  openTable,
  sitDown,
  tableReserves,
} from '@/plugins/games/big-two/model/table.reducer.ts'
import { Bankroll } from '@/plugins/games/big-two/session/bankroll.service.ts'
import {
  createKeyStore,
  type StorageLike,
} from '@/plugins/games/big-two/session/key-store.helper.ts'
import { tableRoom } from '@/plugins/games/big-two/session/table-room.service.ts'
import { actor, seededRandom } from './big-two.fixture.ts'

const setup = (coins: number | null) => {
  const balances = new Map<string, number | null>([
    ['alice', coins],
    ['bob', 300],
  ])
  const boards = new Map<string, BigTwoBoard>()
  const commits: { roomId: string; patch: RoomPatch<BigTwoBoard, BigTwoPart> }[] = []
  const requests: { roomId: string; options: RoomTurnOptions | undefined }[] = []
  const open = vi.fn((roomId: string): PartitionedRoom<BigTwoBoard, BigTwoPart> => ({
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

const openOptions = { name: 'Lunch', pointValue: 10, buyIn: 520 }

describe('big two bankroll', () => {
  it('moves farm coins into the table stack, tops up, and returns coins on leave', async () => {
    const { bankroll, balances, boards, commits, requests, open } = setup(1_000)
    await bankroll.open('table-1', openOptions)
    expect(open).toHaveBeenLastCalledWith('table-1')
    expect(balances.get('alice')).toBe(480)
    expect(balances.get('bob')).toBe(300)
    expect(boards.get('table-1')?.table?.seats[0]?.stack).toBe(520)
    expect(boards.get('table-1')?.table?.pointValue).toBe(10)
    expect(boards.get('table-1')?.table?.updatedAt).toBe(5_000)
    expect(tableReserves(boards.get('table-1')?.table ?? null)).toBe(520)
    expect(readReserves(boards.get('table-1')?.table ?? null)).toEqual({ [FARM_COINS]: 520 })
    expect(requests[0]).toEqual({
      roomId: 'table-1',
      options: { tokens: [{ ownerUid: 'alice', tokenId: FARM_COINS }] },
    })
    expect(commits[0].patch.tokens).toEqual([
      { ownerUid: 'alice', tokenId: FARM_COINS, delta: -520, reason: 'big-two buy-in' },
    ])
    await bankroll.topUp('table-1', 100)
    expect(boards.get('table-1')?.table?.seats[0]?.stack).toBe(620)
    expect(balances.get('alice')).toBe(380)
    expect(tableReserves(boards.get('table-1')?.table ?? null)).toBe(620)
    expect(commits[1].patch.tokens).toEqual([
      { ownerUid: 'alice', tokenId: FARM_COINS, delta: -100, reason: 'big-two top-up' },
    ])
    await bankroll.leave('table-1')
    expect(balances.get('alice')).toBe(1_000)
    expect(balances.get('bob')).toBe(300)
    expect(boards.get('table-1')?.table?.hostUid).toBeNull()
    expect(tableReserves(boards.get('table-1')?.table ?? null)).toBe(0)
    expect(commits[2].patch.tokens).toEqual([
      { ownerUid: 'alice', tokenId: FARM_COINS, delta: 620, reason: 'big-two cash-out' },
    ])
    expect(commits).toHaveLength(3)
  })

  it('rejects buy-ins and top-ups that exceed my farm coins without writing', async () => {
    const { bankroll, balances, boards, commits } = setup(519)
    await expect(bankroll.open('table-1', openOptions)).rejects.toThrow(/得返 519 個農場金幣/)
    expect(balances.get('alice')).toBe(519)
    expect(balances.get('bob')).toBe(300)
    expect(boards.size).toBe(0)
    expect(commits).toEqual([])
    const rich = setup(1_000)
    await rich.bankroll.open('table-1', openOptions)
    const before = structuredClone(rich.boards.get('table-1'))
    await expect(rich.bankroll.topUp('table-1', 999)).rejects.toThrow(/得返/)
    expect(rich.boards.get('table-1')).toEqual(before)
    expect(rich.balances.get('alice')).toBe(480)
    expect(rich.commits).toHaveLength(1)
  })

  it('moves the largest buy-in at the highest point value and reads the table back', async () => {
    const { bankroll, balances, boards } = setup(5_200_000)
    await bankroll.open('table-1', { name: 'High', pointValue: 10_000, buyIn: 5_200_000 })
    expect(balances.get('alice')).toBe(0)
    expect(readReserves(boards.get('table-1')?.table ?? null)).toEqual({ [FARM_COINS]: 5_200_000 })
    await bankroll.leave('table-1')
    expect(balances.get('alice')).toBe(5_200_000)
    const short = setup(519_999)
    await expect(
      short.bankroll.open('table-1', { name: 'High', pointValue: 10_000, buyIn: 520_000 }),
    ).rejects.toThrow('你得返 519,999 個農場金幣。')
    expect(short.commits).toEqual([])
  })

  it('asks players without an initialized balance to open the Farm first', async () => {
    const { bankroll, balances, boards, commits } = setup(null)
    await expect(bankroll.open('table-1', openOptions)).rejects.toThrow(/請先開一次農場/)
    expect(balances.get('alice')).toBeNull()
    expect(balances.get('bob')).toBe(300)
    expect(boards.size).toBe(0)
    expect(commits).toEqual([])
  })

  it('distinguishes an initialized zero balance from a missing farm', async () => {
    const { bankroll, balances, boards, commits } = setup(0)
    await expect(bankroll.open('table-1', openOptions)).rejects.toThrow('你得返 0 個農場金幣。')
    expect(balances.get('alice')).toBe(0)
    expect(boards.size).toBe(0)
    expect(commits).toEqual([])
  })

  it('collects only my unclaimed coins after a room ends, once', async () => {
    const { bankroll, balances, boards, commits } = setup(1_000)
    let table = openTable(null, { name: 'Lunch', pointValue: 10 }, actor('alice'))
    table = sitDown(table, { seat: 0, buyIn: 520 }, actor('alice'))
    table = sitDown(table, { seat: 1, buyIn: 800 }, actor('bob'))
    const ended = endRoom(table, actor('alice'))
    boards.set('table-1', { table: ended })
    expect(readReserves(ended)).toEqual({ [FARM_COINS]: 1_320 })
    await bankroll.collect('table-1')
    expect(balances.get('alice')).toBe(1_520)
    expect(balances.get('bob')).toBe(300)
    expect(boards.get('table-1')?.table?.unclaimed).toEqual([
      { uid: 'bob', name: 'BOB', amount: 800 },
    ])
    expect(readReserves(boards.get('table-1')?.table ?? null)).toEqual({ [FARM_COINS]: 800 })
    expect(commits[0].patch.tokens).toEqual([
      { ownerUid: 'alice', tokenId: FARM_COINS, delta: 520, reason: 'big-two collect' },
    ])
    await expect(bankroll.collect('table-1')).rejects.toThrow(/冇你可以收嘅錢/)
    expect(balances.get('alice')).toBe(1_520)
    expect(commits).toHaveLength(1)
  })

  it('reads empty legacy reserves as zero and rejects unreadable saves', () => {
    expect(readReserves(null)).toEqual({ [FARM_COINS]: 0 })
    expect(() => readReserves({ version: 1, name: '' })).toThrow('讀唔到呢張枱。')
  })

  it('adapts a partitioned room to a table room and cleans up listeners', async () => {
    const unsubscribe = vi.fn()
    let boardListener: ((board: BigTwoBoard) => void) | undefined
    const room: PartitionedRoom<BigTwoBoard, BigTwoPart> = {
      watchBoard: vi.fn((receive) => {
        boardListener = receive
        return unsubscribe
      }),
      watchPart: () => () => {},
      watchBalance: () => () => {},
      transact: vi.fn(async (_keys, change) => {
        change(
          { board: { table: null }, part: () => null, balance: () => null },
          {
            player: { uid: 'alice', displayName: 'Alice', avatar: { presetId: 'default' } },
            now: 1,
          },
        )
      }),
    }
    const received: unknown[] = []
    const adapted = tableRoom(room)
    const stop = adapted.subscribe(
      (value) => received.push(value),
      () => {},
    )
    await vi.waitFor(() => expect(boardListener).toBeDefined())
    boardListener?.({ table: null })
    expect(received).toEqual([null])
    stop()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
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
