import * as z from 'zod/mini'
import { describe, expect, test, vi } from 'vitest'
import { createKernel } from '@/kernel/sdk.ts'
import type { AnyGamePlugin, SyncManifest } from '@/kernel/types.ts'
import { toPartKey } from '@/shared/data/part-key.dto.ts'
import { toTokenId } from '@/shared/data/token-id.dto.ts'
import { createFakeSession } from './session.fixture.ts'

const coin = toTokenId('garden.coin')
const badge = toTokenId('garden.badge')
const room = {
  schemaVersion: 1,
  board: z.object({ round: z.number() }),
  part: z.object({ score: z.number() }),
  emptyBoard: () => ({ round: 0 }),
  maxParts: 50,
  partWriters: 'owner-only' as const,
}
const game = (id: string, sync: SyncManifest): AnyGamePlugin => ({
  kind: 'game',
  id,
  name: id,
  icon: 'G',
  defaultRoomId: 'main',
  layout: 'scene',
  sync,
  load: async () => ({ mount: () => () => {} }),
})
const garden = game('garden', {
  archetype: 'persistent-social',
  room,
  tokens: {
    issues: [
      { id: coin, label: 'Coins', max: 1000 },
      { id: badge, label: 'Badges', max: 100 },
    ],
  },
})
const cards = game('cards', {
  archetype: 'turn-based',
  room,
  tokens: { uses: [{ id: coin, roomId: 'world' }] },
})
const boot = () => {
  const fake = createFakeSession()
  const kernel = createKernel({ initialSkinId: 'default', session: fake.readable })
  kernel.host.boot([garden, cards])
  return { fake, kernel }
}

describe('scoped game runtime rooms and tokens', () => {
  test('binds token watchers to the signed-in owner and declared issuer room', () => {
    const { fake, kernel } = boot()
    const runtime = kernel.games.create({ gameId: 'cards', roomId: 'table-a', playerId: 'bob' })!
    const receive = vi.fn()
    const fail = vi.fn()
    const stop = runtime.tokens.watch(coin, receive, fail, 'view')
    runtime.tokens.watch(coin, vi.fn(), fail, 'detect')
    expect(fake.data.openPartitionedRoom).toHaveBeenCalledOnce()
    expect(fake.data.openPartitionedRoom).toHaveBeenCalledWith(
      'garden',
      'world',
      room,
      expect.objectContaining({ manifest: { issues: garden.sync?.tokens?.issues } }),
    )
    const source = fake.data.openPartitionedRoom.mock.results[0]!.value
    expect(source.watchBalance).toHaveBeenCalledWith('alice', coin, receive, fail, 'view')
    expect(() => runtime.tokens.watch(badge, receive, fail)).toThrow('declare')
    expect('data' in runtime).toBe(false)
    stop()
    expect(source.watchBalance.mock.results[0]!.value).toHaveBeenCalledOnce()
    fake.signOut()
    for (const result of source.watchBalance.mock.results)
      expect(result.value).toHaveBeenCalledOnce()
    expect(() => runtime.tokens.watch(coin, receive, fail)).toThrow('closed')
    kernel.dispose()
  })

  test('reuses the current issuer room and preserves separate rooms of the same game', () => {
    const { fake, kernel } = boot()
    const runtime = kernel.games.create({ gameId: 'garden', roomId: 'world' })!
    const current = runtime.room!
    runtime.tokens.watch(coin, vi.fn(), vi.fn())
    expect(runtime.rooms!.open('world')).toBe(current)
    expect(fake.data.openPartitionedRoom).toHaveBeenCalledOnce()
    const second = runtime.rooms!.open('other')
    expect(second).not.toBe(current)
    expect(runtime.rooms!.open('other')).toBe(second)
    expect(fake.data.openPartitionedRoom.mock.calls).toHaveLength(2)
    kernel.dispose()
  })

  test('starts beforeDispose turns before closing all room and directory listeners', async () => {
    const { fake, kernel } = boot()
    kernel.host.launchGame('garden', 'world')
    const runtime = kernel.games.create(kernel.host.getState().activeGame!)!
    const current = runtime.room!
    current.watchBoard(vi.fn(), vi.fn(), 'view')
    current.watchPart(toPartKey('alice'), vi.fn(), vi.fn(), 'focus')
    current.watchBalance('alice', coin, vi.fn(), vi.fn(), 'detect')
    runtime.rooms!.watch(vi.fn(), vi.fn(), 'view')
    const source = fake.data.openPartitionedRoom.mock.results[0]!.value
    const stopped = fake.data.watchQuery.mock.results.at(-1)!.value
    let finish = () => {}
    const gate = new Promise<void>((resolve) => {
      finish = resolve
    })
    const completed = vi.fn()
    source.transact.mockImplementationOnce(async () => {
      await gate
      completed()
    })
    const exit = vi.fn(() => current.transact([toPartKey('alice')], () => ({})))
    runtime.beforeDispose(exit)
    const cancelled = vi.fn()
    runtime.beforeDispose(cancelled)()
    kernel.host.exitGame()
    expect(exit).toHaveBeenCalledOnce()
    expect(cancelled).not.toHaveBeenCalled()
    expect(source.transact).toHaveBeenCalledOnce()
    expect(completed).not.toHaveBeenCalled()
    expect(source.watchBoard.mock.results[0]!.value).toHaveBeenCalledOnce()
    expect(source.watchPart.mock.results[0]!.value).toHaveBeenCalledOnce()
    expect(source.watchBalance.mock.results[0]!.value).toHaveBeenCalledOnce()
    expect(stopped).toHaveBeenCalledOnce()
    expect(() => current.watchBoard(vi.fn(), vi.fn())).toThrow('closed')
    expect(() => current.transact([], () => ({}))).toThrow('closed')
    expect(() => runtime.rooms!.open('other')).toThrow('closed')
    finish()
    await gate
    await Promise.resolve()
    expect(completed).toHaveBeenCalledOnce()
    kernel.dispose()
    expect(exit).toHaveBeenCalledOnce()
  })
})
