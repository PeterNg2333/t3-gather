import * as z from 'zod/mini'
import { describe, expect, test, vi } from 'vitest'
import { GAME_ROOMS } from '@/kernel/firebase/constants.ts'
import { GameRoomService } from '@/kernel/firebase/game-room.service.ts'
import { PartitionedRoomService } from '@/kernel/firebase/partitioned-room.service.ts'
import type { PartitionedRoom, RoomSpec, RoomView } from '@/kernel/ports/room.port.ts'
import { toPartKey, type PartKey } from '@/shared/data/part-key.dto.ts'
import { createRoomStore } from './room-store.fixture.ts'

const BoardSchema = z.object({ round: z.number(), at: z.number() })
const PartSchema = z.object({ coins: z.number() })

type Board = z.infer<typeof BoardSchema>
type Part = z.infer<typeof PartSchema>

const alice = toPartKey('alice')
const bob = toPartKey('bob')
const BOARD = 'gameRooms/demo__room__parts'
const LEGACY = 'gameRooms/demo__room'
const partPath = (key: string) => `${BOARD}/parts/${key}`

const spec = (changes: Partial<RoomSpec<Board, Part>> = {}): RoomSpec<Board, Part> => ({
  schemaVersion: 1,
  board: BoardSchema,
  part: PartSchema,
  emptyBoard: () => ({ round: 0, at: 0 }),
  maxParts: 50,
  partWriters: 'any-member',
  ...changes,
})

const legacy = {
  roomId: 'room',
  readPart: (state: unknown, key: PartKey): Part | null => {
    const players = z
      .record(z.string(), PartSchema)
      .safeParse((state as { players?: unknown }).players)
    return players.success ? (players.data[key] ?? null) : null
  },
}

const openRoom = (
  store: ReturnType<typeof createRoomStore>,
  roomSpec = spec(),
  uid = 'alice',
  now = () => 5_000,
): PartitionedRoom<Board, Part> =>
  new PartitionedRoomService<Board, Part>(store.data, {
    gameId: 'demo',
    roomId: 'room',
    spec: roomSpec,
    player: () => ({ uid, displayName: uid, avatar: { presetId: 'default' } }),
    now,
    backoff: () => Promise.resolve(),
  })

const parts = (entries: [PartKey, Part][]) => new Map(entries)

const seedLegacy = (store: ReturnType<typeof createRoomStore>) =>
  store.seed(LEGACY, {
    gameId: 'demo',
    roomId: 'room',
    schemaVersion: 1,
    revision: 7,
    updatedAt: 1,
    updatedBy: 'carol',
    state: { players: { alice: { coins: 40 }, bob: { coins: 9 } } },
  })

describe('PartitionedRoomService transactions', () => {
  test('writes the board and several parts in one transaction, then only changed docs', async () => {
    const store = createRoomStore()
    const room = openRoom(store)

    await room.transact([alice, bob], (view) => ({
      board: { round: view.board.round + 1, at: 0 },
      parts: parts([
        [alice, { coins: 1 }],
        [bob, { coins: 2 }],
      ]),
    }))
    expect(store.commits).toEqual([[BOARD, partPath('alice'), partPath('bob')]])
    expect(store.docs.get(partPath('bob'))).toMatchObject({
      gameId: 'demo',
      roomId: 'room',
      partKey: 'bob',
      revision: 1,
      updatedBy: 'alice',
      state: { coins: 2 },
    })

    await room.transact([alice, bob], (view) => ({
      board: view.board,
      parts: parts([
        [alice, { coins: (view.part(alice)?.coins ?? 0) + 5 }],
        [bob, { coins: 2 }],
      ]),
    }))
    expect(store.commits[1]).toEqual([partPath('alice')])
    expect(store.docs.get(partPath('alice'))).toMatchObject({ revision: 2, state: { coins: 6 } })
    expect(store.docs.get(BOARD)?.revision).toBe(1)
  })

  test('creates the board when the first turn writes only a part', async () => {
    const store = createRoomStore()
    await openRoom(store).transact([alice], () => ({ parts: parts([[alice, { coins: 3 }]]) }))
    expect(store.docs.get(BOARD)).toMatchObject({ revision: 1, state: { round: 0, at: 0 } })
    expect(store.docs.get(BOARD)).toMatchObject({
      syncVersion: 1,
      maxParts: 50,
      partKeys: ['alice'],
      partWriters: 'any-member',
    })
  })

  test('creates a missing board once, then skips unchanged turns', async () => {
    const store = createRoomStore()
    await openRoom(store).transact([alice], (view) => ({ board: view.board }))
    await openRoom(store).transact([alice], (view) => ({ board: view.board }))
    await openRoom(store).transact([], () => ({}))
    expect(store.commits).toEqual([[BOARD]])
  })

  test('retries a turn that another client overtook and keeps both updates', async () => {
    const store = createRoomStore()
    const room = openRoom(store)
    await room.transact([alice], () => ({ parts: parts([[alice, { coins: 10 }]]) }))
    store.onceBeforeCommit(() =>
      store.seed(partPath('alice'), {
        ...store.docs.get(partPath('alice'))!,
        revision: 2,
        state: { coins: 100 },
      }),
    )
    const change = vi.fn((view: RoomView<Board, Part>) => ({
      parts: parts([[alice, { coins: (view.part(alice)?.coins ?? 0) + 1 }]]),
    }))

    await room.transact([alice], change)

    expect(change).toHaveBeenCalledTimes(2)
    expect(store.docs.get(partPath('alice'))).toMatchObject({ revision: 3, state: { coins: 101 } })
  })

  test('reports a busy room after the configured attempts', async () => {
    const store = createRoomStore()
    const room = openRoom(store)
    await room.transact([alice], () => ({ parts: parts([[alice, { coins: 1 }]]) }))
    let revision = 1
    const overtake = () =>
      store.seed(partPath('alice'), {
        ...store.docs.get(partPath('alice'))!,
        revision: (revision += 1),
      })
    const change = vi.fn(() => {
      store.onceBeforeCommit(overtake)
      return { parts: parts([[alice, { coins: Math.max(1, revision) * 100 }]]) }
    })

    await expect(room.transact([alice], change)).rejects.toMatchObject({
      code: 'room-busy',
      cause: { code: 'permission-denied' },
    })
    expect(change).toHaveBeenCalledTimes(GAME_ROOMS.maxAttempts)
  })

  test('does not retry a rejection that no other client caused', async () => {
    const store = createRoomStore()
    store.seed(BOARD, {
      gameId: 'demo',
      roomId: 'room',
      schemaVersion: 1,
      revision: 1,
      updatedAt: 1,
      updatedBy: 'bob',
      state: { round: 0, at: 0 },
    })
    store.transact.mockImplementationOnce(() =>
      Promise.reject(Object.assign(new Error('no'), { code: 'permission-denied' })),
    )
    const change = vi.fn(() => ({ board: { round: 1, at: 0 } }))
    await expect(openRoom(store).transact([], change)).rejects.toMatchObject({
      code: 'permission-denied',
    })
    expect(store.docs.get(BOARD)?.revision).toBe(1)
  })

  test('rejects a returned part whose key is not in keys', async () => {
    const store = createRoomStore()
    await expect(
      openRoom(store).transact([alice], () => ({ parts: parts([[bob, { coins: 1 }]]) })),
    ).rejects.toThrow(/not in this turn's keys/)
    expect(store.commits).toEqual([])
  })

  test('rejects more keys than the turn limit before any read', async () => {
    const store = createRoomStore()
    const keys = ['a', 'b', 'c', 'd', 'e'].map(toPartKey)
    await expect(openRoom(store).transact(keys, () => ({}))).rejects.toThrow(/at most 4 parts/)
    expect(store.transact).not.toHaveBeenCalled()
    await expect(
      openRoom(store).transact([alice, alice, alice, alice, alice], () => ({})),
    ).resolves.toBeUndefined()
  })

  test('rejects reading a part that the turn did not list', async () => {
    const store = createRoomStore()
    await expect(
      openRoom(store).transact([alice], (view) => ({
        parts: parts([[alice, view.part(bob) ?? { coins: 0 }]]),
      })),
    ).rejects.toThrow(/was not read/)
  })

  test('rejects values that do not match the schema and oversized parts', async () => {
    const store = createRoomStore()
    const room = openRoom(store)
    await expect(
      room.transact([alice], () => ({
        parts: new Map([[alice, { coins: 'many' } as unknown as Part]]),
      })),
    ).rejects.toThrow(/matches its schema/)
    const wide = openRoom(store, {
      ...spec(),
      part: z.record(z.string(), z.number()) as unknown as z.ZodMiniType<Part>,
    })
    const fields = Object.fromEntries(Array.from({ length: 65 }, (_, index) => [`f${index}`, 1]))
    await expect(
      wide.transact([alice], () => ({ parts: new Map([[alice, fields as unknown as Part]]) })),
    ).rejects.toThrow(/more than 64 fields/)
    expect(store.commits).toEqual([])
  })

  test('refuses to overwrite a room saved with a newer schema version', async () => {
    const store = createRoomStore()
    store.seed(BOARD, {
      gameId: 'demo',
      roomId: 'room',
      schemaVersion: 2,
      revision: 4,
      updatedAt: 1,
      updatedBy: 'bob',
      state: { round: 3, at: 0 },
    })
    await expect(
      openRoom(store).transact([], () => ({ board: { round: 9, at: 0 } })),
    ).rejects.toThrow(/newer schema version/)
  })

  test('owner-only rooms reject writes to another player part', async () => {
    const store = createRoomStore()
    const room = openRoom(store, spec({ partWriters: 'owner-only' }))
    await room.transact([alice], () => ({ parts: parts([[alice, { coins: 1 }]]) }))
    expect(store.docs.get(BOARD)).toMatchObject({ partWriters: 'owner-only' })
    await expect(
      room.transact([bob], () => ({ parts: parts([[bob, { coins: 1 }]]) })),
    ).rejects.toThrow(/Only the owner/)
    await expect(
      openRoom(store, spec({ partWriters: 'any-member' })).transact([], () => ({})),
    ).rejects.toThrow(/uses partWriters "owner-only"/)
  })

  test('passes the room clock and player to the reducer', async () => {
    const store = createRoomStore()
    const now = vi.fn(() => 42_000)
    const dateNow = vi.spyOn(Date, 'now')
    await openRoom(store, spec(), 'bob', now).transact([], (view, turn) => ({
      board: { round: view.board.round + 1, at: turn.now },
    }))
    expect(store.docs.get(BOARD)).toMatchObject({
      updatedBy: 'bob',
      state: { round: 1, at: 42_000 },
    })
    expect(now).toHaveBeenCalledTimes(1)
    expect(dateNow).not.toHaveBeenCalled()
    dateNow.mockRestore()
  })
})

describe('PartitionedRoomService legacy migration', () => {
  test('copies a legacy value into a new part once and never writes the legacy room', async () => {
    const store = createRoomStore()
    seedLegacy(store)
    const room = openRoom(store, spec({ legacy }))
    const seen: (Part | null)[] = []

    await room.transact([alice], (view) => {
      seen.push(view.part(alice))
      return {}
    })
    await room.transact([alice], (view) => {
      seen.push(view.part(alice))
      return { parts: parts([[alice, { coins: (view.part(alice)?.coins ?? 0) + 1 }]]) }
    })

    expect(seen).toEqual([{ coins: 40 }, { coins: 40 }])
    expect(store.reads.filter((path) => path === LEGACY)).toHaveLength(1)
    expect(store.docs.get(partPath('alice'))).toMatchObject({ revision: 2, state: { coins: 41 } })
    expect(store.docs.get(LEGACY)?.revision).toBe(7)
    expect(store.commits.flat()).not.toContain(LEGACY)
  })

  test('a retry after another client migrated the part does not copy again', async () => {
    const store = createRoomStore()
    seedLegacy(store)
    const room = openRoom(store, spec({ legacy }))
    store.onceBeforeCommit(() =>
      store.seed(partPath('alice'), {
        gameId: 'demo',
        roomId: 'room',
        partKey: 'alice',
        schemaVersion: 1,
        revision: 1,
        updatedAt: 1,
        updatedBy: 'alice',
        state: { coins: 40 },
      }),
    )

    await room.transact([alice], (view) => ({
      parts: parts([[alice, { coins: (view.part(alice)?.coins ?? 0) + 5 }]]),
    }))

    expect(store.reads.filter((path) => path === LEGACY)).toHaveLength(3)
    expect(store.docs.get(partPath('alice'))).toMatchObject({ revision: 2, state: { coins: 45 } })
    expect(store.docs.get(LEGACY)?.revision).toBe(7)
  })

  test('returns null when the legacy room or the legacy entry is missing', async () => {
    const store = createRoomStore()
    const room = openRoom(store, spec({ legacy }))
    const seen: (Part | null)[] = []
    await room.transact([alice], (view) => {
      seen.push(view.part(alice))
      return {}
    })
    seedLegacy(store)
    await room.transact([toPartKey('carol')], (view) => {
      seen.push(view.part(toPartKey('carol')))
      return {}
    })
    expect(seen).toEqual([null, null])
    expect(store.commits).toEqual([[BOARD]])
  })

  test('owner-only rooms show but do not copy another player legacy value', async () => {
    const store = createRoomStore()
    seedLegacy(store)
    const room = openRoom(store, spec({ legacy, partWriters: 'owner-only' }))
    let seen: Part | null = null
    await room.transact([bob], (view) => {
      seen = view.part(bob)
      return {}
    })
    expect(seen).toEqual({ coins: 9 })
    expect(store.docs.has(partPath('bob'))).toBe(false)
  })

  test('rejects a legacy room with a different logical ID', () => {
    const store = createRoomStore()
    expect(
      () =>
        new PartitionedRoomService<Board, Part>(store.data, {
          gameId: 'demo',
          roomId: 'other',
          spec: spec({ legacy }),
          player: () => ({ uid: 'alice', displayName: 'a', avatar: { presetId: 'default' } }),
          now: () => 1,
        }),
    ).toThrow(/same logical room ID/)
  })
})

describe('PartitionedRoomService watchers', () => {
  test('watchBoard sends the empty board, then stored boards, and reports invalid boards', () => {
    const store = createRoomStore()
    const receive = vi.fn()
    const fail = vi.fn()
    const stop = openRoom(store).watchBoard(receive, fail, 'view')
    store.seed(BOARD, {
      gameId: 'demo',
      roomId: 'room',
      schemaVersion: 1,
      revision: 1,
      updatedAt: 1,
      updatedBy: 'bob',
      state: { round: 2, at: 0 },
    })
    store.seed(BOARD, { ...store.docs.get(BOARD)!, revision: 2, state: { round: 'x' } })
    stop()
    store.seed(BOARD, { ...store.docs.get(BOARD)!, revision: 3, state: { round: 4, at: 0 } })
    expect(receive.mock.calls).toEqual([[{ round: 0, at: 0 }], [{ round: 2, at: 0 }]])
    expect(fail).toHaveBeenCalledTimes(1)
  })

  test('watchPart falls back to the legacy value until the part exists', async () => {
    const store = createRoomStore()
    seedLegacy(store)
    const receive = vi.fn()
    const stop = openRoom(store, spec({ legacy })).watchPart(alice, receive, vi.fn(), 'focus')
    await vi.waitFor(() => expect(receive).toHaveBeenCalledWith({ coins: 40 }))
    store.seed(partPath('alice'), {
      gameId: 'demo',
      roomId: 'room',
      partKey: 'alice',
      schemaVersion: 1,
      revision: 1,
      updatedAt: 1,
      updatedBy: 'alice',
      state: { coins: 41 },
    })
    expect(receive).toHaveBeenLastCalledWith({ coins: 41 })
    stop()
  })

  test('watchPart without a legacy source sends null for a missing part', async () => {
    const store = createRoomStore()
    const receive = vi.fn()
    openRoom(store).watchPart(bob, receive, vi.fn())
    await vi.waitFor(() => expect(receive).toHaveBeenCalledWith(null))
    expect(store.transact).not.toHaveBeenCalled()
  })
})

describe('board-only partitioned room', () => {
  test('writes the same envelope and revisions as GameRoom', async () => {
    const legacyStore = createRoomStore()
    const partitionedStore = createRoomStore()
    const player = () => ({ uid: 'alice', displayName: 'Alice', avatar: { presetId: 'default' } })
    const gameRoom = new GameRoomService<Board>(legacyStore.data, {
      gameId: 'demo',
      roomId: 'room',
      player,
      now: () => 5_000,
    })
    const room = openRoom(partitionedStore)
    for (const round of [1, 2, 3]) {
      await gameRoom.transact(() => ({ round, at: 5_000 }))
      await room.transact([], () => ({ board: { round, at: 5_000 } }))
    }
    expect(partitionedStore.docs.get(BOARD)).toMatchObject(legacyStore.docs.get(LEGACY)!)
    expect(partitionedStore.docs.get(BOARD)?.revision).toBe(3)
  })
})
