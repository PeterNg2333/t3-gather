import * as z from 'zod/mini'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import type { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import { FirestoreAdapter } from '@/kernel/firebase/firestore.adapter.ts'
import type { DataPort } from '@/kernel/ports/data.port.ts'
import type { RoomSpec, RoomTokenContext, TokenIssuer } from '@/kernel/ports/room.port.ts'
import { toPartKey, type PartKey } from '@/shared/data/part-key.dto.ts'
import { toTokenId } from '@/shared/data/token-id.dto.ts'
import { createTestClient, signInTestUser, type TestUserName } from './emulator.helper.ts'

const ISSUER_GAME = 'sync-token-issuer'
const CONSUMER_GAME = 'sync-token-table'
const COINS = toTokenId('sync-token-issuer.coins')
const TOKEN = { id: COINS, label: 'Coins', max: 1_000_000 }
const ItemSchema = z.record(z.string(), z.int().check(z.gte(0)))
const PartSchema = z.strictObject({
  name: z.string(),
  xp: z.int().check(z.gte(0)),
  items: ItemSchema,
})
const BoardSchema = z.strictObject({ seats: z.record(z.string(), z.int().check(z.gte(0))) })
const LegacyPlayerSchema = z.strictObject({
  name: z.string(),
  xp: z.int().check(z.gte(0)),
  items: ItemSchema,
  coins: z.int().check(z.gte(0)),
  seat: z.int().check(z.gte(0)),
})
const LegacySchema = z.strictObject({ players: z.record(z.string(), LegacyPlayerSchema) })

type LegacyPlayer = z.infer<typeof LegacyPlayerSchema>
type LegacyState = z.infer<typeof LegacySchema>

interface Player {
  client: FirebaseClient
  data: DataPort
  uid: string
  key: PartKey
}

const players = new Map<TestUserName, Player>()
const clients: FirebaseClient[] = []
const player = (name: TestUserName): Player => {
  const found = players.get(name)
  if (!found) throw new Error(`${name} is not signed in`)
  return found
}
const newRoomId = () => `tokens-${crypto.randomUUID()}`
const legacyId = (roomId: string) => `${ISSUER_GAME}__${roomId}`
const issuerId = (roomId: string) => `${legacyId(roomId)}__parts`
const tableId = (roomId: string) => `${CONSUMER_GAME}__${roomId}__parts`

const issuerSpec: RoomSpec<z.infer<typeof BoardSchema>, z.infer<typeof PartSchema>> = {
  schemaVersion: 1,
  board: BoardSchema,
  part: PartSchema,
  emptyBoard: () => ({ seats: {} }),
  maxParts: 50,
  partWriters: 'owner-only',
  legacy: {
    readBoard: (state) => ({
      seats: Object.fromEntries(
        Object.entries(LegacySchema.parse(state).players).map(([uid, value]) => [uid, value.seat]),
      ),
    }),
    readPart: (state, key) => {
      const found = LegacySchema.parse(state).players[key]
      return found ? { name: found.name, xp: found.xp, items: found.items } : null
    },
    readBalances: (state, key) => {
      const found = LegacySchema.parse(state).players[key]
      return found ? { [COINS]: found.coins } : null
    },
  },
}
const tableSpec: RoomSpec<{ chips: number }, { ready: boolean }> = {
  schemaVersion: 1,
  board: z.strictObject({ chips: z.int().check(z.gte(0)) }),
  part: z.strictObject({ ready: z.boolean() }),
  emptyBoard: () => ({ chips: 0 }),
  maxParts: 50,
  partWriters: 'any-member',
}
const issuers = new Map([
  [COINS, { gameId: ISSUER_GAME, spec: TOKEN, room: issuerSpec } satisfies TokenIssuer],
])
const tokenContext = (roomId: string): RoomTokenContext => ({
  manifest: { uses: [{ id: COINS, roomId }] },
  issuers,
})
const openTable = (name: TestUserName, roomId: string) =>
  player(name).data.openPartitionedRoom(CONSUMER_GAME, roomId, tableSpec, tokenContext(roomId))
const request = (name: TestUserName) => ({
  tokens: [{ ownerUid: player(name).uid, tokenId: COINS }],
})
const tokenChange = (name: TestUserName, delta: number) => ({
  ownerUid: player(name).uid,
  tokenId: COINS,
  delta,
  reason: delta < 0 ? 'Table buy-in' : 'Table cash-out',
})
const moveCoins = (name: TestUserName, roomId: string, delta: number) =>
  openTable(name, roomId).transact(
    [],
    (view) => ({ board: { chips: view.board.chips - delta }, tokens: [tokenChange(name, delta)] }),
    request(name),
  )

const legacyPlayer = (name: string, coins: number, xp: number, seat: number): LegacyPlayer => ({
  name,
  coins,
  xp,
  seat,
  items: { seed: seat + 2, tool: 1 },
})
const seedLegacy = async (
  roomId: string,
  aliceCoins = 1000,
  includeBob = true,
): Promise<LegacyState> => {
  const state: LegacyState = {
    players: { [player('alice').uid]: legacyPlayer('Alice', aliceCoins, 12, 0) },
  }
  if (includeBob) state.players[player('bob').uid] = legacyPlayer('Bob', 800, 17, 1)
  await player('alice')
    .data.openGameRoom<LegacyState>(ISSUER_GAME, roomId)
    .transact(() => state)
  return state
}
const snapshots = (roomId: string) =>
  player('alice').data.transact(async (transaction) => {
    const [issuer, table, alice, bob, legacy] = await Promise.all([
      transaction.get({ collection: 'gameRooms', id: issuerId(roomId) }),
      transaction.get({ collection: 'gameRooms', id: tableId(roomId) }),
      transaction.get({ collection: 'parts', parentId: issuerId(roomId), id: player('alice').uid }),
      transaction.get({ collection: 'parts', parentId: issuerId(roomId), id: player('bob').uid }),
      transaction.get({ collection: 'gameRooms', id: legacyId(roomId) }),
    ])
    return { issuer, table, alice, bob, legacy }
  })
type Snapshots = Awaited<ReturnType<typeof snapshots>>
const totalCoins = (stored: Snapshots) =>
  (stored.alice?.balances?.[COINS] ?? 0) +
  (stored.bob?.balances?.[COINS] ?? 0) +
  tableSpec.board.parse(stored.table?.state ?? { chips: 0 }).chips

beforeAll(async () => {
  await Promise.all(
    (['alice', 'bob'] as const).map(async (name) => {
      const client = createTestClient(`partitioned-tokens-${name}`)
      clients.push(client)
      const uid = await signInTestUser(client, name)
      const { firestore } = await client.connectData()
      const data = new FirestoreAdapter(firestore, {
        player: () => ({ uid, displayName: name, avatar: { presetId: 'default' } }),
        now: () => Date.now(),
      })
      players.set(name, { client, data, uid, key: toPartKey(uid) })
    }),
  )
})

afterAll(() => Promise.all(clients.map((client) => client.dispose())))

describe('generic token rooms against the Firebase emulator', () => {
  test('concurrent buy-ins preserve both wallets, XP, legacy data and total supply', async () => {
    const roomId = newRoomId()
    const state = await seedLegacy(roomId)
    const before = await snapshots(roomId)
    await Promise.all([moveCoins('alice', roomId, -250), moveCoins('bob', roomId, -175)])
    const after = await snapshots(roomId)
    expect(after.alice?.balances).toEqual({ [COINS]: 750 })
    expect(after.bob?.balances).toEqual({ [COINS]: 625 })
    expect(after.table).toMatchObject({ state: { chips: 425 }, reserves: { [COINS]: 425 } })
    expect(after.alice?.state).toEqual({ name: 'Alice', xp: 12, items: { seed: 2, tool: 1 } })
    expect(after.bob?.state).toEqual({ name: 'Bob', xp: 17, items: { seed: 3, tool: 1 } })
    expect(after.issuer?.state).toEqual({
      seats: { [player('alice').uid]: 0, [player('bob').uid]: 1 },
    })
    expect(after.issuer?.partKeys).toEqual(
      expect.arrayContaining([player('alice').uid, player('bob').uid]),
    )
    expect(after.issuer?.partKeys).toHaveLength(2)
    expect(totalCoins(after)).toBe(1800)
    expect(after.legacy).toEqual(before.legacy)
    expect(after.legacy?.state).toEqual(state)
    await expect(
      player('alice')
        .data.openGameRoom<LegacyState>(ISSUER_GAME, roomId)
        .transact(() => ({ players: {} })),
    ).rejects.toMatchObject({ code: 'permission-denied' })
    expect((await snapshots(roomId)).legacy).toEqual(before.legacy)
  })

  test('an overbalance buy-in changes no document and grants no coins', async () => {
    const roomId = newRoomId()
    await seedLegacy(roomId)
    const before = await snapshots(roomId)
    await expect(moveCoins('alice', roomId, -1001)).rejects.toThrow('bounds')
    expect(await snapshots(roomId)).toEqual(before)
    expect(before.issuer).toBeNull()
    expect(before.table).toBeNull()
    expect(before.alice).toBeNull()
  })

  test('a missing wallet cannot buy in or receive a starter grant', async () => {
    const roomId = newRoomId()
    await seedLegacy(roomId, 1000, false)
    const before = await snapshots(roomId)
    await expect(moveCoins('bob', roomId, -1)).rejects.toThrow(/wallet|player part/)
    expect(await snapshots(roomId)).toEqual(before)
    expect(before.bob).toBeNull()
    expect(before.issuer).toBeNull()
    expect(before.table).toBeNull()
  })

  test('a real zero balance migrates as zero while an absent owner remains null', async () => {
    const roomId = newRoomId()
    await seedLegacy(roomId, 0, false)
    await openTable('alice', roomId).transact(
      [],
      (view) => {
        expect(view.balance(player('alice').uid, COINS)).toBe(0)
        return {}
      },
      request('alice'),
    )
    await openTable('bob', roomId).transact(
      [],
      (view) => {
        expect(view.balance(player('bob').uid, COINS)).toBeNull()
        return {}
      },
      request('bob'),
    )
    const after = await snapshots(roomId)
    expect(after.alice?.balances).toEqual({ [COINS]: 0 })
    expect(after.alice?.state).toMatchObject({ xp: 12, items: { seed: 2, tool: 1 } })
    expect(after.bob).toBeNull()
    expect(after.table).toMatchObject({ state: { chips: 0 }, reserves: {} })
  })

  test('rejects excess cash-out atomically and conserves a valid full round trip', async () => {
    const roomId = newRoomId()
    await seedLegacy(roomId)
    await Promise.all([moveCoins('alice', roomId, -300), moveCoins('bob', roomId, -200)])
    const before = await snapshots(roomId)
    await expect(
      openTable('alice', roomId).transact(
        [],
        (view) => ({
          board: { chips: view.board.chips + 1 },
          tokens: [tokenChange('alice', 501)],
        }),
        request('alice'),
      ),
    ).rejects.toThrow('reserves')
    expect(await snapshots(roomId)).toEqual(before)
    await moveCoins('alice', roomId, 300)
    const partial = await snapshots(roomId)
    expect(partial.table).toMatchObject({ state: { chips: 200 }, reserves: { [COINS]: 200 } })
    expect(totalCoins(partial)).toBe(1800)
    await moveCoins('bob', roomId, 200)
    const after = await snapshots(roomId)
    expect(after.alice?.balances).toEqual({ [COINS]: 1000 })
    expect(after.bob?.balances).toEqual({ [COINS]: 800 })
    expect(after.table).toMatchObject({ state: { chips: 0 }, reserves: { [COINS]: 0 } })
    expect(after.alice?.state).toEqual(before.alice?.state)
    expect(after.bob?.state).toEqual(before.bob?.state)
    expect(after.legacy).toEqual(before.legacy)
    expect(totalCoins(after)).toBe(1800)
  })

  test('corrupt present legacy data fails before the callback and writes no wallet or table', async () => {
    const roomId = newRoomId()
    await player('alice')
      .data.openGameRoom<Record<string, unknown>>(ISSUER_GAME, roomId)
      .transact(() => ({
        players: {
          [player('alice').uid]: { name: 'Alice', xp: 12, items: {}, seat: 0, coins: 'invalid' },
        },
      }))
    const before = await snapshots(roomId)
    const change = vi.fn(() => ({ board: { chips: 1 }, tokens: [tokenChange('alice', -1)] }))
    await expect(
      openTable('alice', roomId).transact([], change, request('alice')),
    ).rejects.toThrow()
    expect(change).not.toHaveBeenCalled()
    expect(await snapshots(roomId)).toEqual(before)
  })
})
