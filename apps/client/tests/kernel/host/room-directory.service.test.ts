import { describe, expect, test, vi } from 'vitest'
import * as z from 'zod/mini'
import { watchRoomDirectory } from '@/kernel/host/room-directory.service.ts'
import { GAME_ROOMS } from '@/kernel/firebase/constants.ts'
import type { DataPort, FailHandler, QuerySpec, StoredDoc } from '@/kernel/ports/data.port.ts'
import type { Interest } from '@/kernel/ports/feed.port.ts'
import type { RoomSpec } from '@/kernel/ports/room.port.ts'
import type { GameRoomDoc } from '@/shared/data/game.dto.ts'

const spec: RoomSpec<{ round: number }, Record<string, never>> = {
  schemaVersion: 1,
  board: z.strictObject({ round: z.int().check(z.gte(0)) }),
  part: z.strictObject({}),
  emptyBoard: () => ({ round: 0 }),
  maxParts: 8,
  partWriters: 'owner-only',
  legacy: {
    readPart: () => null,
    readBoard: (value) => ({
      round: z.strictObject({ legacyRound: z.int() }).parse(value).legacyRound,
    }),
  },
}

const document = (id: string, patch: Partial<GameRoomDoc> = {}): StoredDoc<GameRoomDoc> => ({
  id,
  data: {
    gameId: 'cards',
    roomId: 'table-1',
    schemaVersion: 1,
    revision: 1,
    updatedAt: 1,
    updatedBy: 'alice',
    state: { legacyRound: 2 },
    ...patch,
  },
})

const fixture = (interest?: Interest, roomSpec = spec) => {
  let receiveDocs: (docs: readonly StoredDoc<GameRoomDoc>[]) => void = () => {}
  let reject: FailHandler = () => {}
  const stop = vi.fn()
  const watchQuery = vi.fn(
    (
      _query: QuerySpec<'gameRooms'>,
      receive: typeof receiveDocs,
      fail: FailHandler,
      _interest?: Interest,
    ) => {
      void _interest
      receiveDocs = receive
      reject = fail
      return stop
    },
  )
  const data = { watchQuery } as unknown as DataPort
  const receive = vi.fn()
  const fail = vi.fn()
  const unsubscribe = watchRoomDirectory(data, 'cards', roomSpec, receive, fail, interest)
  return {
    watchQuery,
    receive,
    fail,
    unsubscribe,
    stop,
    emit: (docs: readonly StoredDoc<GameRoomDoc>[]) => receiveDocs(docs),
    reject: (error: Error) => reject(error),
  }
}

describe('game room directory', () => {
  test.each(['legacy-first', 'partitioned-first'])(
    'prefers the partitioned save in %s document order',
    (order) => {
      const fake = fixture()
      const legacy = document('cards__table-1')
      const partitioned = document('cards__table-1__parts', { syncVersion: 1, state: { round: 7 } })
      fake.emit(order === 'legacy-first' ? [legacy, partitioned] : [partitioned, legacy])
      expect(fake.receive).toHaveBeenCalledOnce()
      expect(fake.receive).toHaveBeenCalledWith([{ roomId: 'table-1', board: { round: 7 } }])
      expect(fake.fail).not.toHaveBeenCalled()
    },
  )

  test('subscribes only to the declared game with a bounded query and the requested interest', () => {
    const fake = fixture('focus')
    expect(GAME_ROOMS.directoryLimit).toBeGreaterThan(0)
    expect(GAME_ROOMS.directoryLimit).toBeLessThanOrEqual(100)
    expect(fake.watchQuery).toHaveBeenCalledWith(
      {
        collection: 'gameRooms',
        where: [{ field: 'gameId', op: '==', value: 'cards' }],
        limit: GAME_ROOMS.directoryLimit,
      },
      expect.any(Function),
      fake.fail,
      'focus',
    )
    expect(fake.unsubscribe).toBe(fake.stop)
    fake.unsubscribe()
    expect(fake.stop).toHaveBeenCalledOnce()
    const background = fixture()
    expect(background.watchQuery.mock.calls[0][3]).toBe('view')
    background.unsubscribe()
  })

  test('decodes legacy-only rooms and delivers an empty directory after all rooms leave', () => {
    const fake = fixture('detect')
    fake.emit([
      document('cards__table-1'),
      document('cards__table-2', { roomId: 'table-2', state: { legacyRound: 3 } }),
    ])
    expect(fake.receive).toHaveBeenLastCalledWith([
      { roomId: 'table-1', board: { round: 2 } },
      { roomId: 'table-2', board: { round: 3 } },
    ])
    fake.emit([])
    expect(fake.receive).toHaveBeenLastCalledWith([])
    expect(fake.fail).not.toHaveBeenCalled()
  })

  test.each([
    [
      'a newer save',
      { schemaVersion: 2, syncVersion: 1, state: { round: 2 } },
      'newer game version',
    ],
    ['an invalid new save', { syncVersion: 1, state: { round: -1 } }, 'does not match its schema'],
    ['an invalid legacy save', { state: { other: 3 } }, 'legacyRound'],
  ] as const)('fails rather than showing a partial directory for %s', (_name, patch, message) => {
    const fake = fixture()
    fake.emit([
      document('cards__valid', { roomId: 'valid', syncVersion: 1, state: { round: 1 } }),
      document('cards__invalid', { roomId: 'invalid', ...patch }),
    ])
    expect(fake.receive).not.toHaveBeenCalled()
    expect(fake.fail).toHaveBeenCalledOnce()
    expect(fake.fail.mock.calls[0][0].message).toContain(message)
  })

  test('rejects a legacy save when the declared game has no legacy decoder', () => {
    const newOnly = { ...spec }
    delete newOnly.legacy
    const fake = fixture('view', newOnly)
    fake.emit([document('cards__table-1')])
    expect(fake.receive).not.toHaveBeenCalled()
    expect(fake.fail.mock.calls[0][0].message).toContain('does not match its schema')
  })

  test('forwards subscription permission failures unchanged', () => {
    const fake = fixture()
    const error = new Error('permission-denied')
    fake.reject(error)
    expect(fake.fail).toHaveBeenCalledWith(error)
    expect(fake.receive).not.toHaveBeenCalled()
    fake.unsubscribe()
  })
})
