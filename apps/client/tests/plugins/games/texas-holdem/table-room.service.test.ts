import { describe, expect, test, vi } from 'vitest'
import type { GameRoom, PartitionedRoom } from '@/kernel/sdk.ts'
import { tableRoom } from '@/plugins/games/texas-holdem/session/table-room.service.ts'
import type { HoldemBoard, HoldemPart } from '@/plugins/games/texas-holdem/model/sync.dto.ts'
import type { TableState } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import { seatedTable } from './holdem.fixture.ts'

const fixture = () => {
  const initial = seatedTable({ alice: 400, bob: 600 })
  const turn = {
    player: { uid: 'alice', displayName: 'Alice', avatar: { presetId: 'default' } },
    now: 5_000,
  }
  const view = { board: { table: initial }, part: () => null, balance: () => null }
  const stop = vi.fn()
  const watchBoard = vi.fn<PartitionedRoom<HoldemBoard, HoldemPart>['watchBoard']>(() => stop)
  const transact = vi.fn<PartitionedRoom<HoldemBoard, HoldemPart>['transact']>(async () => {})
  const room: PartitionedRoom<HoldemBoard, HoldemPart> = {
    watchBoard,
    watchPart: () => () => {},
    watchBalance: () => () => {},
    transact,
  }
  return { initial, turn, view, stop, watchBoard, transact, adapter: tableRoom(room) }
}

describe('Holdem table room adapter', () => {
  test('passes the kernel turn unchanged and preserves reducer determinism on transaction retries', async () => {
    const fake = fixture()
    const update = vi.fn<Parameters<GameRoom<TableState | null>['transact']>[0]>((table, turn) => {
      if (!table) throw new Error('A table must exist.')
      return { ...table, name: turn.player.displayName, updatedAt: turn.now }
    })
    await fake.adapter.transact(update)
    const [keys, change] = fake.transact.mock.calls[0]
    expect(keys).toEqual([])
    const first = change(fake.view, fake.turn)
    const retry = change(fake.view, fake.turn)
    expect(first).toEqual(retry)
    expect(first).toEqual({
      board: { table: { ...fake.initial, name: 'Alice', updatedAt: 5_000 } },
    })
    expect(update).toHaveBeenNthCalledWith(1, fake.initial, fake.turn)
    expect(update).toHaveBeenNthCalledWith(2, fake.initial, fake.turn)
    expect(fake.view.board.table).toEqual(fake.initial)
  })

  test('forwards both reducer and transaction errors without writing a substitute table', async () => {
    const fake = fixture()
    fake.transact.mockImplementation(async (_keys, change) => {
      change(fake.view, fake.turn)
    })
    const invalid = new Error('stale hand')
    await expect(
      fake.adapter.transact(() => {
        throw invalid
      }),
    ).rejects.toBe(invalid)
    const denied = new Error('permission-denied')
    fake.transact.mockRejectedValueOnce(denied)
    await expect(fake.adapter.transact(() => fake.initial)).rejects.toBe(denied)
  })

  test('bootstraps migration without changing the board before it attaches the live subscription', async () => {
    const fake = fixture()
    const bootstrap = Promise.withResolvers<void>()
    fake.transact.mockReturnValueOnce(bootstrap.promise)
    const receive = vi.fn()
    const fail = vi.fn()
    const dispose = fake.adapter.subscribe(receive, fail)
    expect(typeof dispose).toBe('function')
    expect(fake.watchBoard).not.toHaveBeenCalled()
    const [keys, change] = fake.transact.mock.calls[0]
    expect(keys).toEqual([])
    expect(change(fake.view, fake.turn)).toEqual({})
    expect(change(fake.view, fake.turn)).toEqual({})
    expect(fake.view.board.table).toEqual(fake.initial)
    bootstrap.resolve()
    await vi.waitFor(() => expect(fake.watchBoard).toHaveBeenCalledOnce())
    expect(fake.transact).toHaveBeenCalledOnce()
    expect(fail).not.toHaveBeenCalled()
    dispose()
  })

  test.each(['resolve', 'reject'] as const)(
    'does not subscribe or report a late bootstrap %s after disposal',
    async (outcome) => {
      const fake = fixture()
      const bootstrap = Promise.withResolvers<void>()
      fake.transact.mockReturnValueOnce(bootstrap.promise)
      const receive = vi.fn()
      const fail = vi.fn()
      const dispose = fake.adapter.subscribe(receive, fail)
      dispose()
      dispose()
      if (outcome === 'resolve') bootstrap.resolve()
      else bootstrap.reject(new Error('late bootstrap failure'))
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(fake.watchBoard).not.toHaveBeenCalled()
      expect(fake.stop).not.toHaveBeenCalled()
      expect(receive).not.toHaveBeenCalled()
      expect(fail).not.toHaveBeenCalled()
    },
  )

  test('forwards a bootstrap failure without attaching a stale legacy listener', async () => {
    const fake = fixture()
    const denied = new Error('migration denied')
    fake.transact.mockRejectedValueOnce(denied)
    const fail = vi.fn()
    const dispose = fake.adapter.subscribe(vi.fn(), fail)
    await vi.waitFor(() => expect(fail).toHaveBeenCalledWith(denied))
    expect(fake.watchBoard).not.toHaveBeenCalled()
    dispose()
  })

  test('cleans up a listener when its first synchronous snapshot disposes the subscription', async () => {
    const fake = fixture()
    let dispose = () => {}
    fake.watchBoard.mockImplementationOnce((receive) => {
      receive({ table: fake.initial })
      return fake.stop
    })
    dispose = fake.adapter.subscribe(() => dispose(), vi.fn())
    await vi.waitFor(() => expect(fake.stop).toHaveBeenCalledOnce())
    dispose()
    expect(fake.stop).toHaveBeenCalledOnce()
  })

  test('forwards synchronous bootstrap and subscription errors', async () => {
    const fake = fixture()
    const denied = new Error('room is closed')
    fake.transact.mockImplementationOnce(() => {
      throw denied
    })
    const fail = vi.fn()
    fake.adapter.subscribe(vi.fn(), fail)()
    expect(fail).toHaveBeenCalledWith(denied)
    fake.watchBoard.mockImplementationOnce(() => {
      throw new Error('listener failed')
    })
    const dispose = fake.adapter.subscribe(vi.fn(), fail)
    await vi.waitFor(() =>
      expect(fail).toHaveBeenLastCalledWith(
        expect.objectContaining({ message: 'listener failed' }),
      ),
    )
    dispose()
  })

  test('maps table snapshots including an empty room and forwards listener errors and cleanup', async () => {
    const fake = fixture()
    const receive = vi.fn()
    const fail = vi.fn()
    const stop = fake.adapter.subscribe(receive, fail)
    await vi.waitFor(() => expect(fake.watchBoard).toHaveBeenCalledOnce())
    const [receiveBoard, failBoard] = fake.watchBoard.mock.calls[0]
    receiveBoard({ table: fake.initial })
    receiveBoard({ table: null })
    expect(receive).toHaveBeenNthCalledWith(1, fake.initial)
    expect(receive).toHaveBeenNthCalledWith(2, null)
    const denied = new Error('listener rejected')
    failBoard(denied)
    expect(fail).toHaveBeenCalledWith(denied)
    stop()
    stop()
    expect(fake.stop).toHaveBeenCalledOnce()
    receiveBoard({ table: fake.initial })
    failBoard(new Error('late listener failure'))
    expect(receive).toHaveBeenCalledTimes(2)
    expect(fail).toHaveBeenCalledOnce()
  })
})
