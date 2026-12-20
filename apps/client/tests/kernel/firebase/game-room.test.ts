import { afterEach, describe, expect, test, vi } from 'vitest'
import { GAME_ROOMS } from '@/kernel/firebase/constants.ts'
import { GameRoomService } from '@/kernel/firebase/game-room.service.ts'
import { RoomBusyError, roomRetryDelayMs } from '@/kernel/firebase/room-retry.helper.ts'
import type { RoomBackoff } from '@/kernel/firebase/room-retry.helper.ts'
import { createRoomStore } from './room-store.fixture.ts'

interface Counter {
  count: number
}

const ROOM = 'gameRooms/demo__room'

const openRoom = (store: ReturnType<typeof createRoomStore>, backoff?: RoomBackoff) =>
  new GameRoomService<Counter>(store.data, {
    gameId: 'demo',
    roomId: 'room',
    player: () => ({ uid: 'alice', displayName: 'Alice', avatar: { presetId: 'default' } }),
    now: () => 5_000,
    backoff,
  })

const overtake = (store: ReturnType<typeof createRoomStore>) => {
  const current = store.docs.get(ROOM)!
  const count = (current.state as Counter).count + 1
  store.seed(ROOM, { ...current, revision: current.revision + 1, state: { count } })
}

const increment = (state: Counter | null): Counter => ({ count: (state?.count ?? 0) + 1 })

const denied = (): Error => Object.assign(new Error('no'), { code: 'permission-denied' })

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('GameRoomService contention', () => {
  test('a turn overtaken more often than the old limit of 5 still lands without losing updates', async () => {
    const store = createRoomStore()
    const backoff = vi.fn<RoomBackoff>(() => Promise.resolve())
    const room = openRoom(store, backoff)
    await room.transact(increment)
    let overtakes = 9
    const change = vi.fn((state: Counter | null) => {
      if (overtakes > 0) {
        overtakes -= 1
        store.onceBeforeCommit(() => overtake(store))
      }
      return increment(state)
    })

    await room.transact(change)

    expect(change).toHaveBeenCalledTimes(10)
    expect(backoff.mock.calls.map(([attempt]) => attempt)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(store.docs.get(ROOM)).toMatchObject({ revision: 11, state: { count: 11 } })
  })

  test('reports a busy room, not a raw permission error, after the last attempt', async () => {
    const store = createRoomStore()
    const backoff = vi.fn<RoomBackoff>(() => Promise.resolve())
    const room = openRoom(store, backoff)
    await room.transact(increment)
    const change = vi.fn((state: Counter | null) => {
      store.onceBeforeCommit(() => overtake(store))
      return increment(state)
    })

    const failure = await room.transact(change).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(RoomBusyError)
    expect(failure).toMatchObject({
      code: 'room-busy',
      cause: { code: 'permission-denied' },
    })
    expect(change).toHaveBeenCalledTimes(GAME_ROOMS.maxAttempts)
    expect(backoff).toHaveBeenCalledTimes(GAME_ROOMS.maxAttempts - 1)
    expect(store.docs.get(ROOM)?.revision).toBe(1 + GAME_ROOMS.maxAttempts)
  })

  test('a rejection that no other client caused fails at once without waiting', async () => {
    const store = createRoomStore()
    const backoff = vi.fn<RoomBackoff>(() => Promise.resolve())
    const room = openRoom(store, backoff)
    await room.transact(increment)
    const change = vi.fn((state: Counter | null) => {
      store.onceBeforeCommit(() => {
        throw denied()
      })
      return increment(state)
    })

    await expect(room.transact(change)).rejects.toMatchObject({ code: 'permission-denied' })

    expect(change).toHaveBeenCalledTimes(1)
    expect(backoff).not.toHaveBeenCalled()
    expect(store.docs.get(ROOM)?.revision).toBe(1)
  })

  test('a rejection before the room was read is not treated as contention', async () => {
    const store = createRoomStore()
    const backoff = vi.fn<RoomBackoff>(() => Promise.resolve())
    const room = openRoom(store, backoff)
    await room.transact(increment)
    store.transact.mockImplementationOnce(() => Promise.reject(denied()))

    await expect(room.transact(increment)).rejects.toMatchObject({ code: 'permission-denied' })

    expect(backoff).not.toHaveBeenCalled()
    expect(store.docs.get(ROOM)?.revision).toBe(1)
  })

  test('errors that are not permission errors are never retried', async () => {
    const store = createRoomStore()
    const backoff = vi.fn<RoomBackoff>(() => Promise.resolve())
    const change = vi.fn((): Counter => {
      throw new Error('bad move')
    })

    await expect(openRoom(store, backoff).transact(change)).rejects.toThrow('bad move')

    expect(change).toHaveBeenCalledTimes(1)
    expect(backoff).not.toHaveBeenCalled()
  })

  test('the default backoff waits a random delay before the retry', async () => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const store = createRoomStore()
    const room = openRoom(store)
    await room.transact(increment)
    let overtaken = false
    const change = vi.fn((state: Counter | null) => {
      if (!overtaken) {
        overtaken = true
        store.onceBeforeCommit(() => overtake(store))
      }
      return increment(state)
    })

    const done = room.transact(change)
    await vi.advanceTimersByTimeAsync(roomRetryDelayMs(1, 0.5) - 1)
    expect(change).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await done

    expect(change).toHaveBeenCalledTimes(2)
    expect(store.docs.get(ROOM)).toMatchObject({ revision: 3, state: { count: 3 } })
  })
})

describe('roomRetryDelayMs', () => {
  test('grows from the base delay and stops at the maximum', () => {
    expect(roomRetryDelayMs(1, 0)).toBe(0)
    expect(roomRetryDelayMs(1, 1)).toBe(GAME_ROOMS.retryBaseDelayMs)
    expect(roomRetryDelayMs(2, 1)).toBe(GAME_ROOMS.retryBaseDelayMs * 2)
    expect(roomRetryDelayMs(GAME_ROOMS.maxAttempts, 1)).toBe(GAME_ROOMS.retryMaxDelayMs)
    expect(roomRetryDelayMs(Number.MAX_SAFE_INTEGER, 1)).toBe(GAME_ROOMS.retryMaxDelayMs)
  })

  test('keeps zero, negative and out-of-range inputs inside the bounds', () => {
    expect(roomRetryDelayMs(0, 1)).toBe(GAME_ROOMS.retryBaseDelayMs)
    expect(roomRetryDelayMs(-3, 1)).toBe(GAME_ROOMS.retryBaseDelayMs)
    expect(roomRetryDelayMs(3, -0.5)).toBe(0)
    expect(roomRetryDelayMs(3, 2)).toBe(GAME_ROOMS.retryBaseDelayMs * 4)
  })
})
