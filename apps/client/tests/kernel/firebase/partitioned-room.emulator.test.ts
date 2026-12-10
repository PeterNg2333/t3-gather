import * as z from 'zod/mini'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import { FirestoreAdapter } from '@/kernel/firebase/firestore.adapter.ts'
import type { DataPort } from '@/kernel/ports/data.port.ts'
import type { PartitionedRoom, RoomSpec } from '@/kernel/ports/room.port.ts'
import { toPartKey, type PartKey } from '@/shared/data/part-key.dto.ts'
import { createTestClient, signInTestUser, waitFor, type TestUserName } from './emulator.helper.ts'

interface Player {
  client: FirebaseClient
  data: DataPort
  uid: string
  key: PartKey
}

const BoardSchema = z.object({ turns: z.number() })
const PartSchema = z.object({ coins: z.number() })

type Board = z.infer<typeof BoardSchema>
type Part = z.infer<typeof PartSchema>

const players: Partial<Record<TestUserName, Player>> = {}

const player = (name: TestUserName): Player => {
  const found = players[name]
  if (!found) {
    throw new Error(`${name} is not signed in`)
  }
  return found
}

const spec = (changes: Partial<RoomSpec<Board, Part>> = {}): RoomSpec<Board, Part> => ({
  schemaVersion: 1,
  board: BoardSchema,
  part: PartSchema,
  emptyBoard: () => ({ turns: 0 }),
  maxParts: 50,
  partWriters: 'any-member',
  ...changes,
})

const open = (
  name: TestUserName,
  roomId: string,
  roomSpec = spec(),
): PartitionedRoom<Board, Part> => player(name).data.openPartitionedRoom('gomoku', roomId, roomSpec)

const addCoins =
  (key: PartKey, amount: number) => (view: { board: Board; part(key: PartKey): Part | null }) => ({
    board: { turns: view.board.turns + 1 },
    parts: new Map([[key, { coins: (view.part(key)?.coins ?? 0) + amount }]]),
  })

const readDoc = (roomDoc: string, partKey?: string) =>
  player('alice').data.transact((transaction) =>
    partKey
      ? transaction.get({ collection: 'parts', parentId: roomDoc, id: partKey })
      : transaction.get({ collection: 'gameRooms', id: roomDoc }),
  )

beforeAll(async () => {
  const names: TestUserName[] = ['alice', 'bob']
  await Promise.all(
    names.map(async (name) => {
      const client = createTestClient(`rooms-${name}`)
      const uid = await signInTestUser(client, name)
      const { firestore } = await client.connectData()
      const data = new FirestoreAdapter(firestore, {
        player: () => ({ uid, displayName: name, avatar: { presetId: 'default' } }),
        now: () => Date.now(),
      })
      players[name] = { client, data, uid, key: toPartKey(uid) }
    }),
  )
})

afterAll(() => Promise.all(Object.values(players).map((entry) => entry.client.dispose())))

describe('partitioned rooms against the emulator', () => {
  test('concurrent turns on separate parts and one board never lose an update', async () => {
    const roomId = `parts-${Date.now()}`
    const [alice, bob] = [player('alice'), player('bob')]
    await Promise.all([
      ...Array.from({ length: 4 }, () =>
        open('alice', roomId).transact([alice.key], addCoins(alice.key, 1)),
      ),
      ...Array.from({ length: 4 }, () =>
        open('bob', roomId).transact([bob.key], addCoins(bob.key, 2)),
      ),
    ])
    const roomDoc = `gomoku__${roomId}__parts`
    expect(await readDoc(roomDoc)).toMatchObject({ revision: 8, state: { turns: 8 } })
    expect(await readDoc(roomDoc, alice.uid)).toMatchObject({ revision: 4, state: { coins: 4 } })
    expect(await readDoc(roomDoc, bob.uid)).toMatchObject({ revision: 4, state: { coins: 8 } })
  })

  test('two members writing the same part both land', async () => {
    const roomId = `shared-${Date.now()}`
    const alice = player('alice')
    await Promise.all(
      (['alice', 'bob', 'alice', 'bob'] as const).map((name) =>
        open(name, roomId).transact([alice.key], (view) => ({
          parts: new Map([[alice.key, { coins: (view.part(alice.key)?.coins ?? 0) + 1 }]]),
        })),
      ),
    )
    expect(await readDoc(`gomoku__${roomId}__parts`, alice.uid)).toMatchObject({
      revision: 4,
      state: { coins: 4 },
    })
  })

  test('copies a legacy single-document value once and leaves the legacy room untouched', async () => {
    const legacyRoomId = `legacy-${Date.now()}`
    const roomId = legacyRoomId
    const [alice, bob] = [player('alice'), player('bob')]
    await alice.data
      .openGameRoom<{ players: Record<string, Part> }>('gomoku', legacyRoomId)
      .transact(() => ({ players: { [alice.uid]: { coins: 30 }, [bob.uid]: { coins: 7 } } }))
    const legacy = {
      roomId: legacyRoomId,
      readPart: (state: unknown, key: PartKey) => {
        const parsed = z.object({ players: z.record(z.string(), PartSchema) }).safeParse(state)
        return parsed.success ? (parsed.data.players[key] ?? null) : null
      },
    }

    await open('alice', roomId, spec({ legacy })).transact([alice.key], addCoins(alice.key, 5))
    await open('alice', roomId, spec({ legacy })).transact([alice.key], addCoins(alice.key, 5))

    expect(await readDoc(`gomoku__${roomId}__parts`, alice.uid)).toMatchObject({
      revision: 2,
      state: { coins: 40 },
    })
    expect(await readDoc(`gomoku__${legacyRoomId}`)).toMatchObject({ revision: 1 })
    const seen: (Part | null)[] = []
    const stop = open('bob', roomId, spec({ legacy })).watchPart(
      bob.key,
      (value) => seen.push(value),
      (error) => {
        throw error
      },
      'view',
    )
    await waitFor(() => seen.length > 0)
    stop()
    expect(seen.at(-1)).toEqual({ coins: 7 })
  })

  test('owner-only rooms stop a player from writing another player part', async () => {
    const roomId = `owner-${Date.now()}`
    const [alice, bob] = [player('alice'), player('bob')]
    const ownerOnly = spec({ partWriters: 'owner-only' })
    await open('alice', roomId, ownerOnly).transact([alice.key], addCoins(alice.key, 1))
    expect(await readDoc(`gomoku__${roomId}__parts`)).toMatchObject({ partWriters: 'owner-only' })
    await expect(
      open('bob', roomId, ownerOnly).transact([alice.key], addCoins(alice.key, 1)),
    ).rejects.toThrow(/Only the owner/)
    await open('bob', roomId, ownerOnly).transact([bob.key], addCoins(bob.key, 1))
    expect(await readDoc(`gomoku__${roomId}__parts`, alice.uid)).toMatchObject({ revision: 1 })
  })

  test('watchBoard follows board changes and stops after dispose', async () => {
    const roomId = `watch-${Date.now()}`
    const alice = player('alice')
    const boards: Board[] = []
    const stop = open('bob', roomId).watchBoard(
      (board) => boards.push(board),
      (error) => {
        throw error
      },
      'detect',
    )
    await waitFor(() => boards.length > 0)
    await open('alice', roomId).transact([alice.key], addCoins(alice.key, 1))
    await waitFor(() => boards.at(-1)?.turns === 1)
    stop()
    await open('alice', roomId).transact([alice.key], addCoins(alice.key, 1))
    expect(boards.at(-1)).toEqual({ turns: 1 })
    expect(boards[0]).toEqual({ turns: 0 })
  })
})
