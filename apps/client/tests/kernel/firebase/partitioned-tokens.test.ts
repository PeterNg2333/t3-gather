import * as z from 'zod/mini'
import { describe, expect, test, vi } from 'vitest'
import { PartitionedRoomService } from '@/kernel/firebase/partitioned-room.service.ts'
import type { RoomSpec, RoomTokenContext, TokenIssuer } from '@/kernel/ports/room.port.ts'
import type { TokenManifest } from '@/kernel/ports/tokens.port.ts'
import { toPartKey } from '@/shared/data/part-key.dto.ts'
import { toTokenId } from '@/shared/data/token-id.dto.ts'
import { createRoomStore } from './room-store.fixture.ts'

const seeds = toTokenId('garden.seeds')
const badges = toTokenId('garden.badges')
const alice = toPartKey('alice')
const bob = toPartKey('bob')
const issued = [
  { id: seeds, label: 'Seeds', max: 1000 },
  { id: badges, label: 'Badges', max: 100 },
]
const Board = z.object({ seats: z.record(z.string(), z.number()) })
const Part = z.object({ name: z.string() })
const Legacy = z.object({
  players: z.record(
    z.string(),
    z.object({ name: z.string(), seeds: z.number(), badges: z.number(), seat: z.number() }),
  ),
})
const issuerSpec: RoomSpec<z.infer<typeof Board>, z.infer<typeof Part>> = {
  schemaVersion: 1,
  board: Board,
  part: Part,
  emptyBoard: () => ({ seats: {} }),
  maxParts: 50,
  partWriters: 'owner-only',
  legacy: {
    readBoard: (state) => ({
      seats: Object.fromEntries(
        Object.entries(Legacy.parse(state).players).map(([uid, player]) => [uid, player.seat]),
      ),
    }),
    readPart: (state, key) => {
      const player = Legacy.parse(state).players[key]
      return player ? { name: player.name } : null
    },
    readBalances: (state, key) => {
      const player = Legacy.parse(state).players[key]
      return player ? { [seeds]: player.seeds, [badges]: player.badges } : null
    },
  },
}
const consumerSpec: RoomSpec<{ pot: number }, { ready: boolean }> = {
  schemaVersion: 1,
  board: z.object({ pot: z.number() }),
  part: z.object({ ready: z.boolean() }),
  emptyBoard: () => ({ pot: 0 }),
  maxParts: 6,
  partWriters: 'any-member',
  legacy: {
    readBoard: (state) => ({ pot: z.object({ pot: z.number() }).parse(state).pot }),
    readPart: () => null,
    readReserves: (state) => ({ [seeds]: z.object({ pot: z.number() }).parse(state).pot }),
  },
}
const issuers = new Map(
  issued.map((spec) => [
    spec.id,
    { gameId: 'garden', spec, room: issuerSpec } satisfies TokenIssuer,
  ]),
)
const context = (manifest: TokenManifest): RoomTokenContext => ({ manifest, issuers })
const player = (uid = 'alice') => ({ uid, displayName: uid, avatar: { presetId: 'default' } })
const root = 'gameRooms/garden__world__parts'
const wallet = `${root}/parts/alice`
const table = 'gameRooms/cards__table-a__parts'
const request = { tokens: [{ ownerUid: 'alice', tokenId: seeds }] }
const delta = (amount: number, tokenId = seeds, ownerUid = 'alice') => ({
  ownerUid,
  tokenId,
  delta: amount,
  reason: 'Game action',
})

const envelope = (gameId: string, roomId: string, state: Record<string, unknown>) => ({
  gameId,
  roomId,
  schemaVersion: 1,
  revision: 1,
  updatedAt: 1,
  updatedBy: 'alice',
  state,
})
const seedLegacy = (store: ReturnType<typeof createRoomStore>, amount = 100) =>
  store.seed(
    'gameRooms/garden__world',
    envelope('garden', 'world', {
      players: {
        alice: { name: 'Alice', seeds: amount, badges: 5, seat: 0 },
        bob: { name: 'Bob', seeds: 50, badges: 2, seat: 1 },
      },
    }),
  )
const issuer = (store: ReturnType<typeof createRoomStore>, roomId = 'world', spec = issuerSpec) =>
  new PartitionedRoomService(store.data, {
    gameId: 'garden',
    roomId,
    spec,
    tokens: context({ issues: issued }),
    player,
    now: () => 5000,
  })
const consumer = (
  store: ReturnType<typeof createRoomStore>,
  manifest: TokenManifest = { uses: [{ id: seeds, roomId: 'world' }] },
  spec = consumerSpec,
) =>
  new PartitionedRoomService(store.data, {
    gameId: 'cards',
    roomId: 'table-a',
    spec,
    tokens: context(manifest),
    player,
    now: () => 5000,
  })

describe('partitioned token transactions', () => {
  test('atomically bootstraps the issuer body, all legacy seats and balances with a consumer debit', async () => {
    const store = createRoomStore()
    seedLegacy(store)
    await consumer(store).transact(
      [],
      (view) => {
        expect(view.balance('alice', seeds)).toBe(100)
        expect(store.reads).toContain('gameRooms/garden__world')
        return { board: { pot: 20 }, tokens: [delta(-20)] }
      },
      request,
    )
    expect(store.commits).toEqual([[table, root, wallet]])
    expect(store.docs.get(wallet)).toMatchObject({
      state: { name: 'Alice' },
      balances: { [seeds]: 80, [badges]: 5 },
      partKey: 'alice',
    })
    expect(store.docs.get(root)).toMatchObject({
      syncVersion: 1,
      partKeys: ['alice'],
      state: { seats: { alice: 0, bob: 1 } },
    })
    expect(store.docs.get(table)).toMatchObject({ state: { pot: 20 }, reserves: { [seeds]: 20 } })
    expect(store.docs.get('gameRooms/garden__world')?.revision).toBe(1)
  })

  test('conserves escrow on cash-out and does not rewrite the issuer board for wallet-only changes', async () => {
    const store = createRoomStore()
    seedLegacy(store)
    const room = consumer(store)
    await room.transact([], () => ({ board: { pot: 20 }, tokens: [delta(-20)] }), request)
    await room.transact([], () => ({ board: { pot: 5 }, tokens: [delta(15)] }), request)
    expect(store.commits[1]).toEqual([table, wallet])
    expect(store.docs.get(root)?.revision).toBe(1)
    expect(store.docs.get(wallet)?.balances).toEqual({ [seeds]: 95, [badges]: 5 })
    expect(store.docs.get(table)?.reserves).toEqual({ [seeds]: 5 })
    await expect(
      room.transact([], () => ({ board: { pot: 0 }, tokens: [delta(6)] }), request),
    ).rejects.toThrow('reserves')
    expect(store.commits).toHaveLength(2)
    expect(store.docs.get(table)?.state).toEqual({ pot: 5 })
  })

  test('reads multiple token IDs from one issuer part and keeps reserves separate', async () => {
    const store = createRoomStore()
    seedLegacy(store)
    const room = consumer(store, {
      uses: [
        { id: seeds, roomId: 'world' },
        { id: badges, roomId: 'world' },
      ],
    })
    await room.transact(
      [],
      (view) => {
        expect(view.balance('alice', seeds)).toBe(100)
        expect(view.balance('alice', badges)).toBe(5)
        return { tokens: [delta(-20), delta(-2, badges)] }
      },
      {
        tokens: [
          { ownerUid: 'alice', tokenId: seeds },
          { ownerUid: 'alice', tokenId: badges },
        ],
      },
    )
    expect(store.reads.filter((path) => path === wallet)).toHaveLength(1)
    expect(store.docs.get(wallet)?.balances).toEqual({ [seeds]: 80, [badges]: 3 })
    expect(store.docs.get(table)?.reserves).toEqual({ [seeds]: 20, [badges]: 2 })
  })

  test('lets an issuer create a player wallet explicitly and updates only that part afterward', async () => {
    const store = createRoomStore()
    const room = issuer(store)
    await room.transact([alice], (view) => {
      expect(view.balance('alice', seeds)).toBeNull()
      return { parts: new Map([[alice, { name: 'Alice' }]]), tokens: [delta(10)] }
    })
    await room.transact([alice], () => ({ tokens: [delta(1)] }))
    expect(store.commits[1]).toEqual([wallet])
    expect(store.docs.get(root)?.revision).toBe(1)
    expect(store.docs.get(wallet)?.balances).toEqual({ [seeds]: 11 })
    expect(store.docs.get(wallet)?.state).toEqual({ name: 'Alice' })
  })

  test('keeps missing wallets null and never supplies consumer starter grants', async () => {
    const store = createRoomStore()
    const room = consumer(store)
    await expect(
      room.transact(
        [],
        (view) => {
          expect(view.balance('alice', seeds)).toBeNull()
          return { tokens: [delta(-1)] }
        },
        request,
      ),
    ).rejects.toThrow('existing player part')
    expect(store.commits).toEqual([])
    expect(store.docs.has(wallet)).toBe(false)
  })

  test('preserves a real zero balance and keeps room scopes distinct', async () => {
    const store = createRoomStore()
    seedLegacy(store, 0)
    await consumer(store).transact(
      [],
      (view) => {
        expect(view.balance('alice', seeds)).toBe(0)
        return { tokens: [delta(0)] }
      },
      request,
    )
    await consumer(store, { uses: [{ id: seeds, roomId: 'other' }] }).transact(
      [],
      (view) => {
        expect(view.balance('alice', seeds)).toBeNull()
        return {}
      },
      request,
    )
    expect(store.docs.get(wallet)?.balances).toMatchObject({ [seeds]: 0 })
    expect(store.docs.has('gameRooms/garden__other__parts/parts/alice')).toBe(false)
  })

  test('initializes consumer reserves from legacy escrow once and never re-imports them', async () => {
    const store = createRoomStore()
    seedLegacy(store)
    store.seed('gameRooms/cards__table-a', envelope('cards', 'table-a', { pot: 30 }))
    const room = consumer(store)
    await room.transact([], () => ({ board: { pot: 0 }, tokens: [delta(30)] }), request)
    expect(store.docs.get(wallet)?.balances).toMatchObject({ [seeds]: 130 })
    expect(store.docs.get(table)?.reserves).toEqual({ [seeds]: 0 })
    await expect(room.transact([], () => ({ tokens: [delta(1)] }), request)).rejects.toThrow(
      'reserves',
    )
    expect(store.reads.filter((path) => path === 'gameRooms/cards__table-a')).toHaveLength(1)
  })

  test('initializes consumer reserves from seedReserve once and still enforces reserve bounds', async () => {
    const store = createRoomStore()
    seedLegacy(store)
    const room = consumer(store, { uses: [{ id: seeds, roomId: 'world', seedReserve: 50 }] })
    await room.transact([], () => ({ board: { pot: 30 }, tokens: [delta(20)] }), request)
    expect(store.docs.get(wallet)?.balances).toMatchObject({ [seeds]: 120 })
    expect(store.docs.get(table)?.reserves).toEqual({ [seeds]: 30 })
    await expect(room.transact([], () => ({ tokens: [delta(31)] }), request)).rejects.toThrow(
      'reserves',
    )
    expect(() =>
      consumer(store, { uses: [{ id: seeds, roomId: 'world', seedReserve: -1 }] }),
    ).toThrow(/seed reserve/)
  })

  test('rejects undeclared/unread tokens and consumer access to another owner before writes', async () => {
    const store = createRoomStore()
    seedLegacy(store)
    await expect(consumer(store).transact([], () => ({ tokens: [delta(-1)] }))).rejects.toThrow(
      'not read',
    )
    await expect(
      consumer(store).transact([], () => ({}), { tokens: [{ ownerUid: 'bob', tokenId: seeds }] }),
    ).rejects.toThrow('only its own')
    await expect(
      consumer(store).transact([], () => ({}), {
        tokens: [{ ownerUid: 'alice', tokenId: badges }],
      }),
    ).rejects.toThrow('declare')
    await expect(
      issuer(store).transact([alice], () => ({ tokens: [delta(1, seeds, 'bob')] })),
    ).rejects.toThrow('not read')
    expect(store.commits).toEqual([])
  })

  test.each([-101, 901, 0.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects out-of-bounds issuer deltas %s atomically',
    async (amount) => {
      const store = createRoomStore()
      seedLegacy(store)
      await expect(
        issuer(store).transact([alice], () => ({ tokens: [delta(amount)] })),
      ).rejects.toThrow()
      expect(store.commits).toEqual([])
    },
  )

  test('retries a consumer turn against the latest foreign wallet and preserves both debits', async () => {
    const store = createRoomStore()
    seedLegacy(store)
    await issuer(store).transact([alice], () => ({}))
    store.onceBeforeCommit(() =>
      store.seed(wallet, {
        ...store.docs.get(wallet)!,
        revision: 2,
        balances: { [seeds]: 90, [badges]: 5 },
      }),
    )
    const change = vi.fn(() => ({ tokens: [delta(-20)] }))
    await consumer(store).transact([], change, request)
    expect(change).toHaveBeenCalledTimes(2)
    expect(store.docs.get(wallet)?.balances).toMatchObject({ [seeds]: 70 })
    expect(store.docs.get(table)?.reserves).toEqual({ [seeds]: 20 })
  })

  test('does not replace invalid present issuer data with legacy fallback', async () => {
    const store = createRoomStore()
    seedLegacy(store)
    store.seed(wallet, {
      ...envelope('garden', 'world', { name: 7 }),
      partKey: 'alice',
      balances: { [seeds]: 100 },
    })
    await expect(consumer(store).transact([], () => ({}), request)).rejects.toThrow('schema')
    expect(store.commits).toEqual([])
  })

  test('enforces monotonic part limits without rewriting the board for existing parts', async () => {
    const store = createRoomStore()
    const room = issuer(store, 'world', { ...issuerSpec, maxParts: 1, partWriters: 'any-member' })
    await room.transact([alice], () => ({ parts: new Map([[alice, { name: 'Alice' }]]) }))
    await room.transact([alice], () => ({ parts: new Map([[alice, { name: 'A' }]]) }))
    expect(store.commits[1]).toEqual([wallet])
    await expect(
      room.transact([bob], () => ({ parts: new Map([[bob, { name: 'Bob' }]]) })),
    ).rejects.toThrow('part limit')
    expect(store.docs.get(root)?.partKeys).toEqual(['alice'])
  })
})

describe('partitioned balance watchers', () => {
  test('shares the same player document ref with watchPart and preserves zero/missing values', async () => {
    const store = createRoomStore()
    seedLegacy(store, 0)
    const room = issuer(store)
    const balance = vi.fn()
    const stopPart = room.watchPart(alice, vi.fn(), vi.fn(), 'view')
    const stopBalance = room.watchBalance('alice', seeds, balance, vi.fn(), 'view')
    await vi.waitFor(() => expect(balance).toHaveBeenCalledWith(0))
    expect(store.data.watchDoc).toHaveBeenNthCalledWith(
      1,
      { collection: 'parts', parentId: 'garden__world__parts', id: 'alice' },
      expect.any(Function),
      expect.any(Function),
      'view',
    )
    expect(store.data.watchDoc).toHaveBeenNthCalledWith(
      2,
      { collection: 'parts', parentId: 'garden__world__parts', id: 'alice' },
      expect.any(Function),
      expect.any(Function),
      'view',
    )
    stopPart()
    stopBalance()
    const missing = vi.fn()
    const stopMissing = room.watchBalance('carol', seeds, missing, vi.fn())
    await vi.waitFor(() => expect(missing).toHaveBeenCalledWith(null))
    stopMissing()
  })

  test('reports invalid async legacy values and suppresses success/errors after disposal', async () => {
    const store = createRoomStore()
    seedLegacy(store)
    const readPart = vi.fn(() => ({ name: 1 }) as unknown as { name: string })
    const spec = { ...issuerSpec, legacy: { ...issuerSpec.legacy!, readPart } }
    const receive = vi.fn()
    const fail = vi.fn()
    const room = issuer(store, 'world', spec)
    room.watchPart(alice, receive, fail)
    await vi.waitFor(() => expect(fail).toHaveBeenCalledOnce())
    expect(receive).not.toHaveBeenCalled()
    const stoppedFail = vi.fn()
    const stop = room.watchPart(alice, receive, stoppedFail)
    stop()
    await Promise.resolve()
    await Promise.resolve()
    expect(stoppedFail).not.toHaveBeenCalled()
    expect(receive).not.toHaveBeenCalled()
  })
})
