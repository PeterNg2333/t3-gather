import { describe, expect, test } from 'vitest'
import { toPartKey, type RoomView } from '@/kernel/sdk.ts'
import { partitionFarmTransition } from '@/plugins/games/qq-farm/model/partition-transition.helper.ts'
import { farmBoardFromLegacy, splitFarmPart } from '@/plugins/games/qq-farm/model/sync.helper.ts'
import type { FarmBoard, FarmPart } from '@/plugins/games/qq-farm/model/sync.dto.ts'
import { FARM_TOKEN_IDS } from '@/plugins/games/qq-farm/model/tokens.catalog.ts'
import type { FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'
import { alice, bob, carol, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'
import { maxedPlayer, maxedRoom } from './farm-capacity.fixture.ts'

const viewOf = (state: FarmRoomState) => {
  const reads: string[] = []
  const view: RoomView<FarmBoard, FarmPart> = {
    board: farmBoardFromLegacy(state),
    part: (key) => {
      reads.push(key)
      return state.players[key] ? splitFarmPart(state.players[key]).state : null
    },
    balance: (uid, tokenId) =>
      state.players[uid]?.[tokenId === FARM_TOKEN_IDS.coins ? 'coins' : 'vouchers'] ?? null,
  }
  return { view, reads }
}

describe('Farm partition transitions', () => {
  test('allocates from the complete board while only hydrating the new player', () => {
    const state = seedRoomWithPlayers(bob, carol)
    state.players.carol.seat = 39
    const { view, reads } = viewOf(state)
    const turn = { player: alice, now: BASE_TIME }
    const first = partitionFarmTransition(view, { type: 'join' }, turn)
    const retry = partitionFarmTransition(view, { type: 'join' }, turn)
    expect(first).toEqual(retry)
    expect(reads).toEqual(['alice', 'alice'])
    expect(first.patch.board).toEqual({ seats: { bob: 0, carol: 39, alice: 40 }, nextSeat: 41 })
    expect([...(first.patch.parts?.keys() ?? [])]).toEqual(['alice'])
    expect(first.patch.parts?.get(toPartKey('alice'))?.seat).toBe(40)
    expect(first.patch.parts?.get(toPartKey('alice'))).not.toHaveProperty('coins')
    expect(first.patch.tokens).toEqual([
      { ownerUid: 'alice', tokenId: FARM_TOKEN_IDS.coins, delta: 500, reason: 'join' },
      { ownerUid: 'alice', tokenId: FARM_TOKEN_IDS.vouchers, delta: 0, reason: 'join' },
    ])
  })

  test('preserves explicit zero balances when joining an existing farm', () => {
    const state = seedRoomWithPlayers(alice, bob)
    state.players.alice.coins = 0
    state.players.alice.vouchers = 0
    const { view, reads } = viewOf(state)
    const result = partitionFarmTransition(
      view,
      { type: 'join' },
      { player: alice, now: BASE_TIME },
    )
    expect(reads).toEqual(['alice'])
    expect(result.patch.board).toBeUndefined()
    expect(result.patch.tokens).toBeUndefined()
    expect(result.patch.parts?.size).toBe(1)
  })

  test('changes only self and the selected owner while keeping other farms out of the turn', () => {
    const state = seedRoomWithPlayers(alice, bob, carol)
    const { view, reads } = viewOf(state)
    const result = partitionFarmTransition(
      view,
      { type: 'visit-farm', ownerId: bob.uid },
      { player: alice, now: BASE_TIME },
    )
    expect(reads).toEqual(['alice', 'bob'])
    expect(result.patch.board).toBeUndefined()
    expect(result.patch.tokens).toBeUndefined()
    expect([...(result.patch.parts?.keys() ?? [])]).toEqual(['bob'])
    expect(result.patch.parts?.get(toPartKey('bob'))?.social?.visits).toBe(1)
    expect(state.players.bob.social).toBeUndefined()
  })

  test('keeps legacy voucher balances untouched on rejoin and fits maxed Lv.100 part under 64 KiB', () => {
    const state = seedRoomWithPlayers(alice, bob)
    state.players.alice.vouchers = 123
    const { view, reads } = viewOf(state)
    const result = partitionFarmTransition(
      view,
      { type: 'join' },
      { player: alice, now: BASE_TIME },
    )
    expect(reads).toEqual(['alice'])
    expect(result.patch.board).toBeUndefined()
    expect(result.patch.tokens).toBeUndefined()
    expect(JSON.stringify(splitFarmPart(maxedPlayer(0)).state).length).toBeLessThanOrEqual(65_536)
  })

  test('does not reuse a seat or reset a farm when a known part is unavailable', () => {
    const state = seedRoomWithPlayers(alice, bob)
    const { view } = viewOf(state)
    expect(() =>
      partitionFarmTransition(
        { ...view, part: () => null },
        { type: 'join' },
        { player: alice, now: BASE_TIME },
      ),
    ).toThrow(/still loading/)
    expect(() =>
      partitionFarmTransition(
        viewOf(maxedRoom()).view,
        { type: 'join' },
        { player: alice, now: BASE_TIME },
      ),
    ).toThrow(/full/)
  })
})
