import { describe, expect, test } from 'vitest'
import { CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { trainingOffer } from '@/plugins/games/qq-farm/model/progression-training.helper.ts'
import { xpForNextLevel } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { FarmRoomStateSchema } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { grantXp } from '@/plugins/games/qq-farm/actions/ledger.helper.ts'
import { localizeFarmMessage } from '@/plugins/games/qq-farm/model/feedback.helper.ts'
import { act, establishedRoom } from './farm-overhaul.fixture.ts'
import { alice, BASE_TIME } from './farm.fixture.ts'

describe('bounded training for independent activities', () => {
  test.each(['pasture', 'workshop'] as const)(
    '%s training cannot exceed Farm or charge at its cap',
    (domain) => {
      const room = establishedRoom()
      const farm = room.players.alice
      farm.level = 2
      farm[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress'] = {
        level: 1,
        xp: xpForNextLevel(1) - 1,
      }
      farm.barn.radish = 100
      const next = act(room, { type: 'train-domain', domain, cropId: 'radish' })
      const progress =
        next.players.alice[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress']!
      expect(progress).toMatchObject({ level: 2, xp: 8 })
      expect(trainingOffer(next.players.alice, domain, BASE_TIME).capped).toBe(true)
      const before = structuredClone(next)
      expect(() =>
        act(next, { type: 'train-domain', domain, cropId: 'radish' }, BASE_TIME + 3_600_000),
      ).toThrow('Raise your Farm level before training.')
      expect(next).toEqual(before)
      expect(FarmRoomStateSchema.safeParse(next).success).toBe(true)
    },
  )

  test.each(['pasture', 'workshop'] as const)(
    '%s natural XP stops at Farm and banks at most one level',
    (domain) => {
      const room = establishedRoom()
      const farm = room.players.alice
      farm.level = 3
      farm[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress'] = { level: 1, xp: 0 }
      expect(grantXp(farm, 1_000_000, BASE_TIME, alice, domain)).toBe(2)
      const progress = farm[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress']!
      expect(progress).toEqual({ level: 3, xp: xpForNextLevel(3) })
      const capped = structuredClone(farm)
      expect(grantXp(farm, 1_000_000, BASE_TIME, alice, domain)).toBe(0)
      expect(farm).toEqual(capped)
      farm.level = 4
      expect(grantXp(farm, 1, BASE_TIME + 1, alice, domain)).toBe(1)
      expect(progress).toEqual({ level: 4, xp: 1 })
      expect(farm.xp).toBe(0)
    },
  )

  test.each(['pasture', 'workshop'] as const)(
    '%s legacy progress above Farm stays intact and cannot advance',
    (domain) => {
      const farm = establishedRoom().players.alice
      farm.level = 2
      farm[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress'] = { level: 5, xp: 47 }
      const original = structuredClone(farm)
      expect(grantXp(farm, 1_000_000, BASE_TIME, alice, domain)).toBe(0)
      expect(farm).toEqual(original)
      expect(trainingOffer(farm, domain, BASE_TIME).capped).toBe(true)
      farm.level = 6
      expect(trainingOffer(farm, domain, BASE_TIME).capped).toBe(false)
      grantXp(farm, 1, BASE_TIME, alice, domain)
      expect(farm[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress']).toEqual({
        level: 5,
        xp: 48,
      })
    },
  )

  test('rejects buying Farm XP and clamps an older daily session value to the smaller offer', () => {
    const room = establishedRoom()
    const action = { type: 'train-domain', domain: 'pasture', cropId: 'radish' } as const
    Reflect.set(action, 'domain', 'farm')
    const before = structuredClone(room)
    expect(() => act(room, action)).toThrow('Choose a training domain.')
    expect(room).toEqual(before)
    const farm = room.players.alice
    const offer = trainingOffer(farm, 'pasture', BASE_TIME)
    farm.pastureProgress = {
      level: 1,
      xp: 0,
      training: { dayKey: offer.dayKey, count: 1, lastAt: BASE_TIME - 3_600_000, sessionXp: 14 },
    }
    farm.barn.radish = 100
    expect(trainingOffer(farm, 'pasture', BASE_TIME).xp).toBe(9)
    expect(
      act(room, { type: 'train-domain', domain: 'pasture', cropId: 'radish' }).players.alice
        .pastureProgress!.xp,
    ).toBe(9)
    expect(localizeFarmMessage('tc', 'Raise your Farm level before training.')).toBe(
      '請先提升農場等級，再進行訓練。',
    )
  })

  test.for(CROP_IDS)('accepts harvested %s regardless of its purchase level', (cropId) => {
    const room = establishedRoom()
    room.players.alice.pastureProgress = { level: 1, xp: 0 }
    room.players.alice.barn[cropId] = 10
    const offer = trainingOffer(room.players.alice, 'pasture', BASE_TIME)
    const before = structuredClone(room)
    const action = { type: 'train-domain', domain: 'pasture', cropId } as const
    const next = act(room, action)
    expect(act(room, action)).toEqual(next)
    expect(room).toEqual(before)
    expect(next.players.alice.barn[cropId]).toBe(10 - offer.cropQuantity)
    expect(next.players.alice.coins).toBe(room.players.alice.coins - offer.cost)
    expect(next.players.alice.pastureProgress!.xp).toBe(offer.xp)
    expect(next.players.alice.workshopProgress).toEqual(room.players.alice.workshopProgress)
    expect(FarmRoomStateSchema.safeParse(next).success).toBe(true)
  })
  test('allows three hourly sessions and holds its daily XP budget across a level boundary', () => {
    let room = establishedRoom()
    room.players.alice.pastureProgress = { level: 1, xp: xpForNextLevel(1) - 1 }
    room.players.alice.barn.radish = 100
    const first = trainingOffer(room.players.alice, 'pasture', BASE_TIME)
    for (let index = 0; index < 3; index++) {
      const now = BASE_TIME + index * 3_600_000
      const before = structuredClone(room)
      room = act(room, { type: 'train-domain', domain: 'pasture', cropId: 'radish' }, now)
      expect(trainingOffer(room.players.alice, 'pasture', now).xp).toBe(first.xp)
      if (index < 2)
        expect(() =>
          act(room, { type: 'train-domain', domain: 'pasture', cropId: 'radish' }, now + 3_599_999),
        ).toThrow(/hour/)
      expect(before.players.alice.pastureProgress!.training?.count ?? 0).toBe(index)
    }
    expect(room.players.alice.pastureProgress).toMatchObject({ level: 2, xp: first.xp * 3 - 1 })
    expect(first.xp * 3).toBeLessThanOrEqual(xpForNextLevel(1) * 0.15)
    expect(() =>
      act(
        room,
        { type: 'train-domain', domain: 'pasture', cropId: 'radish' },
        BASE_TIME + 3 * 3_600_000,
      ),
    ).toThrow(/midnight JST/)
  })
  test('resets at midnight JST while preserving the one-hour cooldown across midnight', () => {
    let room = establishedRoom()
    room.players.alice.barn.radish = 100
    room.players.alice.workshopProgress = { level: 1, xp: 0 }
    const midnight = Date.UTC(2026, 11, 10, 15)
    room = act(
      room,
      { type: 'train-domain', domain: 'workshop', cropId: 'radish' },
      midnight - 30 * 60_000,
    )
    expect(trainingOffer(room.players.alice, 'workshop', midnight).remaining).toBe(3)
    expect(() =>
      act(room, { type: 'train-domain', domain: 'workshop', cropId: 'radish' }, midnight),
    ).toThrow(/hour/)
    room = act(
      room,
      { type: 'train-domain', domain: 'workshop', cropId: 'radish' },
      midnight + 30 * 60_000,
    )
    expect(trainingOffer(room.players.alice, 'workshop', midnight + 30 * 60_000).remaining).toBe(2)
    expect(trainingOffer(room.players.alice, 'pasture', midnight).remaining).toBe(3)
  })
  test('rejects missing crops and insufficient coins without changing any save', () => {
    const room = establishedRoom()
    room.players.alice.pastureProgress = { level: 1, xp: 0 }
    const before = structuredClone(room)
    expect(() => act(room, { type: 'train-domain', domain: 'pasture', cropId: 'radish' })).toThrow(
      /crops/,
    )
    expect(room).toEqual(before)
    room.players.alice.barn.radish = 999
    room.players.alice.coins = 0
    const poor = structuredClone(room)
    expect(() => act(room, { type: 'train-domain', domain: 'pasture', cropId: 'radish' })).toThrow(
      /coins/,
    )
    expect(room).toEqual(poor)
  })
})
