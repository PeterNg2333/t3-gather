import { describe, expect, test } from 'vitest'
import { appendLog } from '@/plugins/games/qq-farm/actions/ledger.helper.ts'
import { CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { RECIPE_IDS } from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { FarmRoomStateSchema } from '@/plugins/games/qq-farm/model/state.dto.ts'
import type { PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'
import { maxedPlayer } from './farm-capacity.fixture.ts'
import { BASE_TIME } from './farm.fixture.ts'

const invalidCases: { name: string; alter: (farm: PlayerFarm) => void }[] = [
  {
    name: 'negative fodder',
    alter: (farm) => {
      farm.production!.fodder = -1
    },
  },
  {
    name: 'fodder above 1000',
    alter: (farm) => {
      farm.production!.fodder = 1001
    },
  },
  {
    name: 'fractional stock',
    alter: (farm) => {
      farm.production!.poop = 1.5
    },
  },
  {
    name: 'stock above 999',
    alter: (farm) => {
      farm.production!.byproducts!.egg = 1000
    },
  },
  {
    name: 'negative timestamp',
    alter: (farm) => {
      farm.production!.troughUpdatedAt = -1
    },
  },
  {
    name: 'invalid enclosure level',
    alter: (farm) => {
      farm.production!.penLevel = 0
    },
  },
  {
    name: 'wrong enclosure for species',
    alter: (farm) => {
      farm.production!.animals![0].enclosure = 'pen'
    },
  },
  {
    name: 'unknown species',
    alter: (farm) => {
      Reflect.set(farm.production!.animals![0], 'species', 'unknown')
    },
  },
  {
    name: 'too many animals',
    alter: (farm) => {
      farm.production!.animals!.push({ ...farm.production!.animals![0], id: 'extra' })
    },
  },
  {
    name: 'duplicate animal IDs',
    alter: (farm) => {
      farm.production!.animals![1].id = farm.production!.animals![0].id
    },
  },
  {
    name: 'enclosure over capacity',
    alter: (farm) => {
      farm.production!.nestLevel = 1
    },
  },
  {
    name: 'species cycle limit',
    alter: (farm) => {
      farm.production!.animals![0].cyclesDone = 5
    },
  },
  {
    name: 'unproduced ready batches',
    alter: (farm) => {
      farm.production!.animals![0].cyclesDone = 0
    },
  },
  {
    name: 'overflowing visitor seat mask',
    alter: (farm) => {
      farm.production!.animals![0].stolenBySeats = 2 ** 50
    },
  },
  {
    name: 'seventh machine',
    alter: (farm) => {
      farm.production!.machines!.push({ ...farm.production!.machines![0], slot: 6 })
    },
  },
  {
    name: 'duplicate machine slots',
    alter: (farm) => {
      farm.production!.machines![1].slot = 0
    },
  },
  {
    name: 'machine beyond workshop upgrade',
    alter: (farm) => {
      farm.production!.workshop = 5
    },
  },
  {
    name: 'unknown recipe',
    alter: (farm) => {
      Reflect.set(farm.production!.machines![0], 'recipeId', 'unknown')
    },
  },
  {
    name: 'pond beyond capacity',
    alter: (farm) => {
      farm.production!.pondLevel = 1
    },
  },
  {
    name: 'duplicate pond slots',
    alter: (farm) => {
      farm.production!.pondSlots![1].slot = 0
    },
  },
  {
    name: 'fish theft below owner reserve',
    alter: (farm) => {
      farm.production!.pondSlots![0].stolenCount = 3
    },
  },
  {
    name: 'unknown fish',
    alter: (farm) => {
      Reflect.set(farm.production!.pondSlots![0], 'fishId', 'unknown')
    },
  },
  {
    name: 'order count beyond board',
    alter: (farm) => {
      farm.production!.orderGenerations!.push(0)
    },
  },
  {
    name: 'negative order generation',
    alter: (farm) => {
      farm.production!.orderGenerations![0] = -1
    },
  },
  {
    name: 'orders beyond daily cap',
    alter: (farm) => {
      farm.production!.ordersCompletedToday = 11
    },
  },
  {
    name: 'overflowing crop book',
    alter: (farm) => {
      farm.production!.cropBook = 2 ** 24
    },
  },
  {
    name: 'overflowing animal book',
    alter: (farm) => {
      farm.production!.animalBook = 2 ** 18
    },
  },
  {
    name: 'overflowing fish book',
    alter: (farm) => {
      farm.production!.fishBook = 2 ** 10
    },
  },
  {
    name: 'overflowing recipe book',
    alter: (farm) => {
      farm.production!.recipeBook = 2 ** 21
    },
  },
  {
    name: 'check-in streak beyond seven',
    alter: (farm) => {
      farm.production!.checkIn!.streak = 8
    },
  },
  {
    name: 'quest mask beyond three quests',
    alter: (farm) => {
      farm.production!.dailyQuests!.claimedMask = 8
    },
  },
  {
    name: 'duplicate decorations',
    alter: (farm) => {
      farm.production!.decorations[1] = farm.production!.decorations[0]
    },
  },
]
describe('expanded v1 schema boundaries', () => {
  test.for(invalidCases)('rejects $name without changing the supplied save', ({ alter }) => {
    const farm = maxedPlayer(0)
    alter(farm)
    const room = { schemaVersion: 1, players: { [farm.uid]: farm } }
    const before = structuredClone(room)
    expect(FarmRoomStateSchema.safeParse(room).success).toBe(false)
    expect(() => normalizeRoomState(room, farm.uid, BASE_TIME)).toThrow(/compatible/)
    expect(room).toEqual(before)
  })
  test.for(CROP_IDS)('accepts crop %s in a persisted plot', (id) => {
    const farm = maxedPlayer(0)
    farm.plots[0].cropId = id
    expect(
      FarmRoomStateSchema.safeParse({ schemaVersion: 1, players: { [farm.uid]: farm } }).success,
    ).toBe(true)
  })
  test.for(RECIPE_IDS)('accepts recipe %s in a persisted machine', (id) => {
    const farm = maxedPlayer(0)
    farm.production!.machines![0].recipeId = id
    expect(
      FarmRoomStateSchema.safeParse({ schemaVersion: 1, players: { [farm.uid]: farm } }).success,
    ).toBe(true)
  })
  test('accepts zero stocks and empty slots at their minimum upgrade tiers', () => {
    const farm = maxedPlayer(0)
    Object.assign(farm.production!, {
      animals: [],
      machines: [],
      pondSlots: [],
      nestLevel: 1,
      penLevel: 1,
      workshop: 0,
      pondLevel: 1,
      fodder: 0,
      poop: 0,
      animalSeq: 0,
      orderGenerations: [0, 0, 0],
      ordersCompletedToday: 0,
      cropBook: 0,
      animalBook: 0,
      fishBook: 0,
      recipeBook: 0,
      checkIn: { lastDayKey: 0, streak: 1 },
      dailyQuests: { dayKey: 0, harvested: 0, cared: 0, crafted: 0, claimedMask: 0 },
    })
    expect(
      FarmRoomStateSchema.safeParse({ schemaVersion: 1, players: { [farm.uid]: farm } }).success,
    ).toBe(true)
  })
  test('keeps old log IDs and creates compact, deterministic, unique IDs for equal timestamps', () => {
    const farm = maxedPlayer(0)
    const actor = { uid: farm.uid, displayName: farm.displayName, avatar: { presetId: 'default' } }
    farm.log = [
      {
        id: '1700000000000-harvest-legacy-player-0',
        at: BASE_TIME,
        kind: 'harvest',
        actorUid: farm.uid,
        actorName: farm.displayName,
        message: 'Legacy event',
      },
    ]
    const room = { schemaVersion: 1, players: { [farm.uid]: farm } }
    expect(normalizeRoomState(room, farm.uid, BASE_TIME).players[farm.uid].log).toEqual(farm.log)
    const retry = structuredClone(farm)
    for (let index = 0; index < 40; index++) {
      appendLog(farm, BASE_TIME, 'harvest', actor, 'Harvest event')
      appendLog(retry, BASE_TIME, 'harvest', actor, 'Harvest event')
    }
    expect(farm).toEqual(retry)
    expect(farm.log).toHaveLength(20)
    expect(new Set(farm.log.map((entry) => entry.id)).size).toBe(20)
    expect(farm.log.every((entry) => entry.id.length <= 12)).toBe(true)
  })
})
