import { describe, expect, test } from 'vitest'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { FarmBoardSchema, FarmPartSchema } from '@/plugins/games/qq-farm/model/sync.dto.ts'
import {
  emptyFarmBoard,
  farmBoardFromLegacy,
  hydrateFarmPart,
  legacyFarmBalances,
  legacyFarmPart,
  splitFarmPart,
} from '@/plugins/games/qq-farm/model/sync.helper.ts'
import { FARM_TOKEN_CAPS, FARM_TOKEN_IDS } from '@/plugins/games/qq-farm/model/tokens.catalog.ts'
import type { FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'
import { maxedPlayer, maxedRoom } from './farm-capacity.fixture.ts'
import { BASE_TIME } from './farm.fixture.ts'
import legacyJson from './legacy-v1.fixture.json?raw'

const legacy = (): unknown => JSON.parse(legacyJson)

const onePlayer = (): FarmRoomState => {
  const farm = maxedPlayer(0)
  return { schemaVersion: 1, players: { [farm.uid]: farm } }
}

describe('Farm part token separation', () => {
  test('preserves zero balances without granting starter tokens', () => {
    const farm = maxedPlayer(0)
    farm.coins = 0
    farm.vouchers = 0
    const { state, balances } = splitFarmPart(farm)
    expect(Object.hasOwn(state, 'coins')).toBe(false)
    expect(Object.hasOwn(state, 'vouchers')).toBe(false)
    expect(balances).toEqual({ [FARM_TOKEN_IDS.coins]: 0, [FARM_TOKEN_IDS.vouchers]: 0 })
    expect(hydrateFarmPart(state, balances)).toEqual(farm)
  })

  test('preserves large legacy balances up to the safe integer limit', () => {
    const farm = maxedPlayer(0)
    farm.coins = Number.MAX_SAFE_INTEGER
    farm.vouchers = Number.MAX_SAFE_INTEGER
    const { state, balances } = splitFarmPart(farm)
    expect(hydrateFarmPart(state, balances)).toEqual(farm)
    expect(FARM_TOKEN_CAPS).toEqual({
      [FARM_TOKEN_IDS.coins]: Number.MAX_SAFE_INTEGER,
      [FARM_TOKEN_IDS.vouchers]: Number.MAX_SAFE_INTEGER,
    })
  })

  test.each([FARM_TOKEN_IDS.coins, FARM_TOKEN_IDS.vouchers])(
    'requires an explicit balance for %s',
    (tokenId) => {
      const { state, balances } = splitFarmPart(maxedPlayer(0))
      delete balances[tokenId]
      expect(() => hydrateFarmPart(state, balances)).toThrow(/Missing or invalid/)
    },
  )

  test.each([-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid token balance %s',
    (balance) => {
      const farm = maxedPlayer(0)
      const { state, balances } = splitFarmPart(farm)
      balances[FARM_TOKEN_IDS.coins] = balance
      expect(() => hydrateFarmPart(state, balances)).toThrow(/Missing or invalid/)
      farm.vouchers = balance
      expect(() => splitFarmPart(farm)).toThrow(/compatible/)
    },
  )

  test('returns independent nested state for both split and hydrate', () => {
    const farm = maxedPlayer(0)
    const original = structuredClone(farm)
    const { state, balances } = splitFarmPart(farm)
    const hydrated = hydrateFarmPart(state, balances)
    state.plots[0].stolenCount += 1
    hydrated.production!.machines!.pop()
    expect(farm).toEqual(original)
    expect(state.production!.machines).toEqual(original.production!.machines)
    expect(hydrated.plots).toEqual(original.plots)
  })

  test('rejects parts that still contain balances or have corrupt state', () => {
    const farm = maxedPlayer(0)
    expect(FarmPartSchema.safeParse(farm).success).toBe(false)
    const { state, balances } = splitFarmPart(farm)
    state.level = 0
    expect(FarmPartSchema.safeParse(state).success).toBe(false)
    expect(() => hydrateFarmPart(state, balances)).toThrow(/compatible/)
  })
})

describe('Farm membership board migration', () => {
  test('seeds all 50 legacy seats without loading or renumbering individual parts', () => {
    const room = maxedRoom()
    const before = structuredClone(room)
    const board = farmBoardFromLegacy(room)
    expect(board).toEqual({
      seats: Object.fromEntries(Object.values(room.players).map((farm) => [farm.uid, farm.seat])),
      nextSeat: 50,
    })
    expect(FarmBoardSchema.safeParse(board).success).toBe(true)
    expect(room).toEqual(before)
  })

  test('preserves sparse seats and reserves the next seat above every legacy player', () => {
    const room = onePlayer()
    const farm = Object.values(room.players)[0]
    farm.seat = 39
    expect(farmBoardFromLegacy(room)).toEqual({ seats: { [farm.uid]: 39 }, nextSeat: 40 })
  })

  test.each([-1, 50, 0.5])('rejects legacy seat %s', (seat) => {
    const room = onePlayer()
    Object.values(room.players)[0].seat = seat
    expect(() => farmBoardFromLegacy(room)).toThrow(/compatible/)
  })

  test('rejects duplicate seats even when the requested player is missing', () => {
    const first = maxedPlayer(0)
    const second = maxedPlayer(1)
    second.seat = first.seat
    const room = { schemaVersion: 1, players: { [first.uid]: first, [second.uid]: second } }
    expect(() => farmBoardFromLegacy(room)).toThrow(/compatible/)
    expect(() => legacyFarmPart(room, 'missing')).toThrow(/compatible/)
    expect(() => legacyFarmBalances(room, 'missing')).toThrow(/compatible/)
  })

  test('rejects mismatched or unaddressable legacy player IDs', () => {
    const farm = maxedPlayer(0)
    expect(() => farmBoardFromLegacy({ schemaVersion: 1, players: { different: farm } })).toThrow(
      /compatible/,
    )
    farm.uid = 'invalid/player'
    expect(() => farmBoardFromLegacy({ schemaVersion: 1, players: { [farm.uid]: farm } })).toThrow(
      /compatible/,
    )
  })

  test('rejects inconsistent persisted boards and action data on the board', () => {
    for (const board of [
      { seats: { alice: 0, bob: 0 }, nextSeat: 1 },
      { seats: { alice: 4 }, nextSeat: 1 },
      { seats: { alice: 4 }, nextSeat: 6 },
      { seats: {}, nextSeat: 51 },
      { seats: {}, nextSeat: 0, lastAction: {} },
    ]) {
      expect(FarmBoardSchema.safeParse(board).success).toBe(false)
    }
  })
})

describe('Farm lazy legacy parsing', () => {
  test('returns empty membership and absent parts for missing rooms or users', () => {
    for (const input of [null, undefined, { schemaVersion: 1, players: {} }]) {
      expect(farmBoardFromLegacy(input)).toEqual(emptyFarmBoard())
      expect(legacyFarmPart(input, 'alice')).toBeNull()
      expect(legacyFarmBalances(input, 'alice')).toBeNull()
    }
    expect(legacyFarmPart(legacy(), 'missing')).toBeNull()
    expect(legacyFarmBalances(legacy(), 'missing')).toBeNull()
  })

  test('round trips the frozen production save without changing defaults, fields, or balances', () => {
    const input = legacy()
    const old = normalizeRoomState(input)
    const before = JSON.stringify(input)
    for (const [uid, farm] of Object.entries(old.players)) {
      const part = legacyFarmPart(input, uid)
      const balances = legacyFarmBalances(input, uid)
      expect(part).not.toBeNull()
      expect(balances).not.toBeNull()
      const hydrated = hydrateFarmPart(part!, balances!)
      expect({ ...hydrated, plots: hydrated.plots.slice(0, farm.plots.length) }).toEqual(farm)
      expect(hydrated.plots).toHaveLength(24)
      expect(hydrated.plots.slice(farm.plots.length).every((plot) => !plot.unlocked)).toBe(true)
    }
    expect(JSON.stringify(input)).toBe(before)
  })

  test('keeps production normalization deterministic and identical after splitting tokens', () => {
    const old = normalizeRoomState(legacy())
    const part = legacyFarmPart(old, 'alice')!
    const balances = legacyFarmBalances(old, 'alice')!
    const restored = {
      ...old,
      players: { ...old.players, alice: hydrateFarmPart(part, balances) },
    }
    const expected = normalizeRoomState(old, 'alice', BASE_TIME)
    expect(normalizeRoomState(restored, 'alice', BASE_TIME)).toEqual(expected)
    expect(normalizeRoomState(expected, 'alice', BASE_TIME + 60000)).toEqual(expected)
  })

  test('keeps custom room balances separate and never merges legacy grants', () => {
    const first = onePlayer()
    const second = structuredClone(first)
    const uid = Object.keys(first.players)[0]
    first.players[uid].coins = 0
    first.players[uid].vouchers = 1201
    second.players[uid].coins = 1700
    second.players[uid].vouchers = 0
    expect(legacyFarmBalances(first, uid)).toEqual({
      [FARM_TOKEN_IDS.coins]: 0,
      [FARM_TOKEN_IDS.vouchers]: 1201,
    })
    expect(legacyFarmBalances(second, uid)).toEqual({
      [FARM_TOKEN_IDS.coins]: 1700,
      [FARM_TOKEN_IDS.vouchers]: 0,
    })
  })

  test.each([{}, [], { schemaVersion: 2, players: {} }, { schemaVersion: 1, players: null }])(
    'rejects incompatible existing saves instead of resetting them: %j',
    (input) => {
      expect(() => farmBoardFromLegacy(input)).toThrow(/compatible/)
      expect(() => legacyFarmPart(input, 'alice')).toThrow(/compatible/)
      expect(() => legacyFarmBalances(input, 'alice')).toThrow(/compatible/)
    },
  )
})
