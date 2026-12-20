import { describe, expect, test } from 'vitest'
import {
  toPartKey,
  type RoomChange,
  type RoomPatch,
  type RoomTurnOptions,
  type RoomView,
} from '@/kernel/sdk.ts'
import { commitFortuneDraw } from '@/plugins/games/fortune/fortune.hook.ts'
import type { FortunePart } from '@/plugins/games/fortune/fortune.reducer.ts'
import { FARM_COINS, type FortuneBoard } from '@/plugins/games/fortune/fortune.sync.ts'

const alice = toPartKey('alice')
const hongKongNoon = Date.UTC(2026, 11, 18, 4)
const afterFreeDraw: FortunePart = { utcDay: '2026-12-18', drawsToday: 1, stickIndex: 5 }

const fakeRoom = (stored: FortunePart | null, coins: number | null) => {
  const turns: (RoomTurnOptions | undefined)[] = []
  const patches: RoomPatch<FortuneBoard, FortunePart>[] = []
  const room = {
    transact: async (
      _keys: readonly string[],
      change: RoomChange<FortuneBoard, FortunePart>,
      options?: RoomTurnOptions,
    ): Promise<void> => {
      turns.push(options)
      const view: RoomView<FortuneBoard, FortunePart> = {
        board: {},
        part: () => stored,
        balance: () => {
          if (!options?.tokens) throw new Error('This token balance was not read in this turn')
          return coins
        },
      }
      const player = { uid: 'alice', displayName: 'alice', avatar: { presetId: 'default' } }
      patches.push(change(view, { player, now: hongKongNoon }))
    },
  }
  return { room, turns, patches }
}

describe('commitFortuneDraw', () => {
  test('a free draw does not read the farm wallet', async () => {
    const { room, turns, patches } = fakeRoom(null, null)
    await commitFortuneDraw(room, alice, 'alice', 0, false)
    expect(turns).toEqual([undefined])
    expect(patches[0].tokens).toBeUndefined()
    expect(patches[0].parts?.get(alice)).toMatchObject({ utcDay: '2026-12-18', drawsToday: 1 })
  })

  test('a draw that the screen showed as free but is now paid retries once with the wallet and charges 100 coins', async () => {
    const { room, turns, patches } = fakeRoom(afterFreeDraw, 500)
    await commitFortuneDraw(room, alice, 'alice', 0, false)
    expect(turns).toEqual([undefined, { tokens: [{ ownerUid: 'alice', tokenId: FARM_COINS }] }])
    expect(patches).toHaveLength(1)
    expect(patches[0].tokens).toEqual([
      { ownerUid: 'alice', tokenId: FARM_COINS, delta: -100, reason: 'fortune draw' },
    ])
    expect(patches[0].parts?.get(alice)).toMatchObject({ drawsToday: 2 })
  })

  test('a stale free draw without enough coins shows the real coin shortage', async () => {
    const { room } = fakeRoom(afterFreeDraw, 99)
    await expect(commitFortuneDraw(room, alice, 'alice', 0, false)).rejects.toThrow(/金幣不足/)
  })
})
