import { createElement } from 'react'
import { describe, expect, test } from 'vitest'
import { PartitionedRoomService } from '@/kernel/firebase/partitioned-room.service.ts'
import { toPartKey } from '@/shared/data/part-key.dto.ts'
import { farmSync } from '@/plugins/games/qq-farm/farm.sync.ts'
import { partitionFarmTransition } from '@/plugins/games/qq-farm/model/partition-transition.helper.ts'
import {
  ANIMAL_BALANCE_V2,
  LEGACY_ANIMAL_TIMES,
} from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { settlePasture } from '@/plugins/games/qq-farm/model/pasture.helper.ts'
import { productionFor } from '@/plugins/games/qq-farm/model/production.helper.ts'
import {
  migrateStoredFarmPart,
  normalizeRoomState,
} from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { HOUR_MS, MAX_STORED_FED_MS } from '@/plugins/games/qq-farm/model/schema-primitives.dto.ts'
import { MAX_TRAINING_CREDIT } from '@/plugins/games/qq-farm/model/state.dto.ts'
import {
  FarmPartSchema,
  type FarmBoard,
  type FarmPart,
} from '@/plugins/games/qq-farm/model/sync.dto.ts'
import { hydrateFarmPart, splitFarmPart } from '@/plugins/games/qq-farm/model/sync.helper.ts'
import type { PastureAnimalSlot } from '@/plugins/games/qq-farm/model/types.ts'
import { FarmNotices } from '@/plugins/games/qq-farm/overlay/FarmNotices.tsx'
import { createRoomStore } from '@tests/kernel/firebase/room-store.fixture.ts'
import { maxedPlayer } from './farm-capacity.fixture.ts'
import { overlayFor, renderFarm, stockedRoom } from './farm-ui.fixture.ts'
import frozenV1Json from './legacy-v1.fixture.json?raw'
import frozenV2Json from './legacy-v2-pre24h.fixture.json?raw'

interface FrozenV2Fixture {
  board: FarmBoard
  balances: Record<string, number>
  part: FarmPart
}

const BOARD_DOC = 'gameRooms/qq-farm__team-farm__parts'
const DUCK_CYCLE_MS = ANIMAL_BALANCE_V2.duck.cycleHours * HOUR_MS
const SHEEP_CYCLE_MS = ANIMAL_BALANCE_V2.sheep.cycleHours * HOUR_MS
const ELEPHANT_CYCLE_MS = ANIMAL_BALANCE_V2.elephant.cycleHours * HOUR_MS
const SAVED_DUCK_FED_MS = 13_145_457

const loadFrozenV2 = (): FrozenV2Fixture => JSON.parse(frozenV2Json) as FrozenV2Fixture

const partWithDuck = (fedMs: number, timingVersion?: 2) => {
  const { state, balances } = splitFarmPart(maxedPlayer(0))
  const animals = state.production!.animals!
  const index = animals.findIndex((animal) => animal.species === 'duck')
  const duck: PastureAnimalSlot = { ...animals[index], fedMs, timingVersion }
  if (timingVersion === undefined) delete duck.timingVersion
  animals[index] = duck
  return { state, balances, index }
}

describe('Frozen v2 pre-24h production save compatibility', () => {
  test('opens the frozen v2 save through a real join transaction and completes feeding without lost production', async () => {
    const fixture = loadFrozenV2()
    const uid = fixture.part.uid
    const store = createRoomStore()
    const envelope = { gameId: 'qq-farm', roomId: 'team-farm', schemaVersion: 2, updatedAt: 1 }
    store.seed(BOARD_DOC, {
      ...envelope,
      revision: 1,
      updatedBy: uid,
      syncVersion: 1,
      maxParts: farmSync.room.maxParts,
      partKeys: [uid],
      partWriters: 'any-member',
      state: fixture.board,
    })
    store.seed(`${BOARD_DOC}/parts/${uid}`, {
      ...envelope,
      revision: 1,
      updatedBy: uid,
      partKey: uid,
      state: fixture.part,
      balances: fixture.balances,
    })
    const joinNow = (fixture.part.production!.troughUpdatedAt ?? 0) + 1_000
    const room = new PartitionedRoomService<FarmBoard, FarmPart>(store.data, {
      gameId: 'qq-farm',
      roomId: 'team-farm',
      spec: farmSync.room,
      tokens: { issuers: new Map(), manifest: farmSync.tokens },
      player: () => ({
        uid,
        displayName: fixture.part.displayName,
        avatar: { presetId: 'default' },
      }),
      now: () => joinNow,
    })
    await room.transact(
      [toPartKey(uid)],
      (view, turn) => partitionFarmTransition(view, { type: 'join' }, turn).patch,
      { tokens: [] },
    )
    const saved = store.docs.get(`${BOARD_DOC}/parts/${uid}`)?.state as FarmPart
    const animals = saved.production!.animals!
    expect(animals.find((entry) => entry.id === 'a-1')?.fedMs).toBe(DUCK_CYCLE_MS - 1)
    expect(animals.find((entry) => entry.id === 'a-2')?.fedMs).toBe(SHEEP_CYCLE_MS - 1)
    expect(animals.find((entry) => entry.id === 'a-3')?.fedMs).toBe(ELEPHANT_CYCLE_MS - 1)
    expect(animals.find((entry) => entry.id === 'a-4')?.fedMs).toBe(3_600_000)
    expect(saved.trainingCredit).toBe(564)
    expect(saved.plots).toHaveLength(24)
    expect(saved.plots.slice(0, 3)).toEqual(fixture.part.plots)
    expect(saved.plots.slice(3).every((plot) => !plot.unlocked)).toBe(true)

    const hydrated = hydrateFarmPart(saved, fixture.balances)
    const stock = productionFor(hydrated, joinNow)
    settlePasture(stock, joinNow)
    const duck = stock.animals.find((entry) => entry.id === 'a-1')!
    expect(duck.cyclesDone).toBe(2)
    expect(duck.readyBatches).toBe(1)
  })

  test.each([
    [DUCK_CYCLE_MS, DUCK_CYCLE_MS - 1],
    [DUCK_CYCLE_MS - 1, DUCK_CYCLE_MS - 1],
    [0, 0],
    [MAX_STORED_FED_MS, DUCK_CYCLE_MS - 1],
  ])('maps v2 stored fedMs %i to %i without mutating input', (stored, expected) => {
    const { state, index } = partWithDuck(stored, 2)
    const before = structuredClone(state)
    const parsed = FarmPartSchema.safeParse(state)
    expect(parsed.success).toBe(true)
    expect(parsed.data!.production!.animals![index].fedMs).toBe(expected)
    expect(state).toEqual(before)
  })

  test('keeps valid parts unchanged by reference and leaves other animals untouched', () => {
    const { state } = splitFarmPart(maxedPlayer(0))
    expect(migrateStoredFarmPart(state)).toBe(state)
    const parsedValid = FarmPartSchema.safeParse(state)
    expect(parsedValid.success).toBe(true)
    expect(parsedValid.data).toEqual(state)

    const { state: clampedState, index } = partWithDuck(SAVED_DUCK_FED_MS, 2)
    const animals = FarmPartSchema.safeParse(clampedState).data!.production!.animals!
    animals.forEach((animal, position) => {
      if (position !== index) expect(animal).toEqual(clampedState.production!.animals![position])
    })
  })

  test('pads 18-plot legacy v1 saves to 24 locked plots without mutating input', () => {
    const legacy = JSON.parse(frozenV1Json) as { players: Record<string, { plots: unknown[] }> }
    const before = structuredClone(legacy)
    const normalized = normalizeRoomState(legacy, 'alice', 1_700_000_000_000)
    expect(legacy).toEqual(before)
    expect(normalized.players.alice.plots).toHaveLength(24)
    expect(normalized.players.alice.plots.slice(0, 18)).toEqual(before.players.alice.plots)
    expect(normalized.players.alice.plots.slice(18).every((plot) => !plot.unlocked)).toBe(true)
  })

  test('migrates v2 room saves through normalizeRoomState without mutating input', () => {
    const farm = maxedPlayer(0)
    const animals = farm.production!.animals!
    const index = animals.findIndex((animal) => animal.species === 'duck')
    animals[index] = { ...animals[index], fedMs: SAVED_DUCK_FED_MS, timingVersion: 2 }
    const room = { schemaVersion: 1, players: { [farm.uid]: farm } }
    const before = structuredClone(room)
    const normalized = normalizeRoomState(room, farm.uid, 1_700_000_000_000)
    expect(normalized.players[farm.uid].production!.animals![index].fedMs).toBe(DUCK_CYCLE_MS - 1)
    expect(room).toEqual(before)
  })

  test.each([
    ['legacy timing overflow', () => partWithDuck(LEGACY_ANIMAL_TIMES.duck.cycleMs).state],
    [
      'string fedMs',
      () => {
        const { state, index } = partWithDuck(0, 2)
        const animals: unknown[] = state.production!.animals!
        animals[index] = { ...state.production!.animals![index], fedMs: '13145457' }
        return state
      },
    ],
    ['fractional fedMs above cycle', () => partWithDuck(SAVED_DUCK_FED_MS + 0.5, 2).state],
    ['negative fedMs', () => partWithDuck(-1, 2).state],
    ['NaN fedMs', () => partWithDuck(Number.NaN, 2).state],
    ['Infinity fedMs', () => partWithDuck(Number.POSITIVE_INFINITY, 2).state],
    ['fedMs beyond historical 48h ceiling', () => partWithDuck(MAX_STORED_FED_MS + 1, 2).state],
    [
      'trainingCredit at or above floor ceiling',
      () => {
        const { state } = splitFarmPart(maxedPlayer(0))
        state.trainingCredit = MAX_TRAINING_CREDIT
        return state
      },
    ],
    [
      'part with explicit undefined coins key',
      () => {
        const { state } = splitFarmPart(maxedPlayer(0))
        return { ...state, coins: undefined }
      },
    ],
  ])('rejects invalid save: %s', (_label, buildInput) => {
    expect(FarmPartSchema.safeParse(buildInput()).success).toBe(false)
  })
})

describe('Farm opening error visibility', () => {
  test('surfaces schema or join failures instead of hiding them behind the loading banner', () => {
    const overlay = overlayFor(stockedRoom())
    overlay.snapshot.ready = false
    overlay.snapshot.statusTone = 'error'
    overlay.snapshot.statusMessage = 'v2-pre24h-player does not match its schema'
    const rendered = renderFarm(
      'en',
      createElement(FarmNotices, {
        snapshot: overlay.snapshot,
        notice: { message: overlay.snapshot.statusMessage, tone: 'error' },
        viewedFarm: undefined,
        loading: true,
        children: null,
      }),
    )
    expect(rendered.text).toContain('v2-pre24h-player does not match its schema')
    expect(rendered.text).not.toContain('Opening your farm')
    expect(rendered.html).toContain('role="alert"')
    expect(rendered.html).toContain('data-tone="error"')
    expect(rendered.html).not.toContain('class="farm-toast"')
  })

  test('keeps showing the loading banner while opening normally without errors', () => {
    const overlay = overlayFor(stockedRoom())
    overlay.snapshot.ready = false
    const rendered = renderFarm(
      'en',
      createElement(FarmNotices, {
        snapshot: overlay.snapshot,
        notice: null,
        viewedFarm: undefined,
        loading: true,
        children: null,
      }),
    )
    expect(rendered.text).toContain('Opening your farm')
    expect(rendered.html).toContain('role="status"')
    expect(rendered.html).not.toContain('role="alert"')
  })
})
