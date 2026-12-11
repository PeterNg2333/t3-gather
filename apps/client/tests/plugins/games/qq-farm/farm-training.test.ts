import { describe, expect, test } from 'vitest'
import { CROP_CATALOG, CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { TRAINING_CONFIG, XP_EXCHANGE } from '@/plugins/games/qq-farm/model/constants.ts'
import {
  trainingCropQuantity,
  trainingOffer,
} from '@/plugins/games/qq-farm/model/progression-training.helper.ts'
import { xpForNextLevel } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { FarmRoomStateSchema } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { grantXp } from '@/plugins/games/qq-farm/actions/ledger.helper.ts'
import { feedbackText, localizeFarmMessage } from '@/plugins/games/qq-farm/model/feedback.helper.ts'
import { act, establishedRoom } from './farm-overhaul.fixture.ts'
import { alice, BASE_TIME } from './farm.fixture.ts'

const GAP = TRAINING_CONFIG.cooldownMs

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
      const next = act(room, { type: 'train-domain', domain })
      const progress =
        next.players.alice[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress']!
      expect(progress).toMatchObject({ level: 2, xp: 8 })
      expect(trainingOffer(next.players.alice, domain, BASE_TIME).capped).toBe(true)
      const before = structuredClone(next)
      expect(() => act(next, { type: 'train-domain', domain }, BASE_TIME + GAP)).toThrow(
        'Raise your Farm level before training.',
      )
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

  test('Farm XP can be bought with coins at the shared exchange rate and is never capped', () => {
    const room = establishedRoom()
    const farm = room.players.alice
    farm.level = 20
    farm.xp = 0
    farm.coins = 100_000
    const offer = trainingOffer(farm, 'farm', BASE_TIME)
    expect(offer.capped).toBe(false)
    expect(offer.xp).toBe(Math.floor(xpForNextLevel(20) * TRAINING_CONFIG.xpRatio))
    expect(offer.cost).toBe(Math.ceil(offer.xp * XP_EXCHANGE.coinsPerXp))
    const before = structuredClone(room)
    const next = act(room, { type: 'train-domain', domain: 'farm' })
    expect(room).toEqual(before)
    expect(next.players.alice.xp).toBe(offer.xp)
    expect(next.players.alice.coins).toBe(100_000 - offer.cost)
    expect(next.players.alice.farmTraining).toEqual({
      dayKey: offer.dayKey,
      count: 1,
      lastAt: BASE_TIME,
      sessionXp: offer.xp,
    })
    expect(next.players.alice.pastureProgress).toEqual(farm.pastureProgress)
    expect(FarmRoomStateSchema.safeParse(next).success).toBe(true)
  })

  test('crop payment uses the crop selling value: cheap crops need more, rich crops fewer', () => {
    const room = establishedRoom()
    const farm = room.players.alice
    farm.level = 20
    const offer = trainingOffer(farm, 'farm', BASE_TIME)
    const radish = trainingCropQuantity(offer.cost, 'radish')
    const ginseng = trainingCropQuantity(offer.cost, 'ginseng')
    expect(radish).toBe(Math.ceil(offer.cost / CROP_CATALOG.radish.sellPrice))
    expect(radish * CROP_CATALOG.radish.sellPrice).toBeGreaterThanOrEqual(offer.cost)
    expect((radish - 1) * CROP_CATALOG.radish.sellPrice).toBeLessThan(offer.cost)
    expect(ginseng).toBeLessThan(radish)
    expect(trainingCropQuantity(1, 'ginseng')).toBe(1)
    farm.barn.radish = radish
    const coins = farm.coins
    const next = act(room, { type: 'train-domain', domain: 'farm', cropId: 'radish' })
    expect(next.players.alice.barn.radish).toBe(0)
    expect(next.players.alice.coins).toBe(coins)
    expect(next.players.alice.xp).toBe(farm.xp + offer.xp)
  })

  test('rejects unknown domains and clamps an older daily session value to the smaller offer', () => {
    const room = establishedRoom()
    const action = { type: 'train-domain', domain: 'pasture' } as const
    Reflect.set(action, 'domain', 'garden')
    const before = structuredClone(room)
    expect(() => act(room, action)).toThrow('Choose a training domain.')
    const badCrop = { type: 'train-domain', domain: 'farm', cropId: 'radish' } as const
    Reflect.set(badCrop, 'cropId', 'cactus')
    expect(() => act(room, badCrop)).toThrow('Choose a harvested crop.')
    expect(room).toEqual(before)
    const farm = room.players.alice
    const offer = trainingOffer(farm, 'pasture', BASE_TIME)
    farm.pastureProgress = {
      level: 1,
      xp: 0,
      training: { dayKey: offer.dayKey, count: 1, lastAt: BASE_TIME - GAP, sessionXp: 14 },
    }
    expect(trainingOffer(farm, 'pasture', BASE_TIME).xp).toBe(9)
    expect(
      act(room, { type: 'train-domain', domain: 'pasture' }).players.alice.pastureProgress!.xp,
    ).toBe(9)
  })

  test.for(CROP_IDS)('accepts harvested %s regardless of its purchase level', (cropId) => {
    const room = establishedRoom()
    room.players.alice.pastureProgress = { level: 1, xp: 0 }
    room.players.alice.barn[cropId] = 999
    const offer = trainingOffer(room.players.alice, 'pasture', BASE_TIME)
    const quantity = trainingCropQuantity(offer.cost, cropId)
    const before = structuredClone(room)
    const action = { type: 'train-domain', domain: 'pasture', cropId } as const
    const next = act(room, action)
    expect(act(room, action)).toEqual(next)
    expect(room).toEqual(before)
    expect(next.players.alice.barn[cropId]).toBe(999 - quantity)
    expect(next.players.alice.coins).toBe(room.players.alice.coins)
    expect(next.players.alice.pastureProgress!.xp).toBe(offer.xp)
    expect(next.players.alice.workshopProgress).toEqual(room.players.alice.workshopProgress)
    expect(FarmRoomStateSchema.safeParse(next).success).toBe(true)
  })

  test('allows six sessions 30 minutes apart and holds the daily XP across a level-up', () => {
    let room = establishedRoom()
    room.players.alice.pastureProgress = { level: 1, xp: xpForNextLevel(1) - 1 }
    room.players.alice.level = 10
    room.players.alice.coins = 100_000
    const first = trainingOffer(room.players.alice, 'pasture', BASE_TIME)
    for (let index = 0; index < TRAINING_CONFIG.dailySessions; index++) {
      const now = BASE_TIME + index * GAP
      const before = structuredClone(room)
      room = act(room, { type: 'train-domain', domain: 'pasture' }, now)
      expect(trainingOffer(room.players.alice, 'pasture', now).xp).toBe(first.xp)
      if (index < TRAINING_CONFIG.dailySessions - 1)
        expect(() => act(room, { type: 'train-domain', domain: 'pasture' }, now + GAP - 1)).toThrow(
          'Wait for the next training session.',
        )
      expect(before.players.alice.pastureProgress!.training?.count ?? 0).toBe(index)
    }
    expect(room.players.alice.pastureProgress).toMatchObject({
      level: 2,
      xp: first.xp * TRAINING_CONFIG.dailySessions - 1,
    })
    expect(first.xp * TRAINING_CONFIG.dailySessions).toBeLessThanOrEqual(
      xpForNextLevel(1) * TRAINING_CONFIG.xpRatio * TRAINING_CONFIG.dailySessions,
    )
    expect(() =>
      act(
        room,
        { type: 'train-domain', domain: 'pasture' },
        BASE_TIME + TRAINING_CONFIG.dailySessions * GAP,
      ),
    ).toThrow(/midnight JST/)
  })

  test('resets at midnight JST while preserving the cooldown across midnight', () => {
    let room = establishedRoom()
    room.players.alice.workshopProgress = { level: 1, xp: 0 }
    const midnight = Date.UTC(2026, 11, 10, 15)
    room = act(room, { type: 'train-domain', domain: 'workshop' }, midnight - GAP / 2)
    expect(trainingOffer(room.players.alice, 'workshop', midnight).remaining).toBe(
      TRAINING_CONFIG.dailySessions,
    )
    expect(() => act(room, { type: 'train-domain', domain: 'workshop' }, midnight)).toThrow(
      'Wait for the next training session.',
    )
    room = act(room, { type: 'train-domain', domain: 'workshop' }, midnight + GAP / 2)
    expect(trainingOffer(room.players.alice, 'workshop', midnight + GAP / 2).remaining).toBe(
      TRAINING_CONFIG.dailySessions - 1,
    )
    expect(trainingOffer(room.players.alice, 'pasture', midnight).remaining).toBe(
      TRAINING_CONFIG.dailySessions,
    )
    expect(trainingOffer(room.players.alice, 'farm', midnight).remaining).toBe(
      TRAINING_CONFIG.dailySessions,
    )
  })

  test('rejects missing crops and insufficient coins without changing any save', () => {
    const room = establishedRoom()
    room.players.alice.pastureProgress = { level: 1, xp: 0 }
    room.players.alice.barn.radish = 0
    const before = structuredClone(room)
    expect(() => act(room, { type: 'train-domain', domain: 'pasture', cropId: 'radish' })).toThrow(
      'Not enough harvested crops.',
    )
    expect(room).toEqual(before)
    room.players.alice.coins = 0
    const poor = structuredClone(room)
    expect(() => act(room, { type: 'train-domain', domain: 'farm' })).toThrow(/coins/)
    expect(room).toEqual(poor)
  })

  test('shows training success and every training error in Traditional Chinese', () => {
    const room = establishedRoom()
    room.players.alice.coins = 100_000
    const action = { type: 'train-domain', domain: 'farm' } as const
    const result = { message: 'Training complete: +9 Farm XP.', tone: 'success' as const }
    expect(feedbackText('tc', action, result)).toBe('訓練完成！農場經驗 +9。')
    expect(
      feedbackText('tc', action, { ...result, message: 'Training complete: +3 Pasture XP.' }),
    ).toBe('訓練完成！牧場經驗 +3。')
    for (const message of [
      'Raise your Farm level before training.',
      'Training resets at midnight JST.',
      'Wait for the next training session.',
      'Not enough harvested crops.',
      'Not enough coins for this training session.',
      'Choose a training domain.',
      'Choose a harvested crop.',
    ])
      expect(localizeFarmMessage('tc', message), message).not.toBe('未能完成操作，請再試一次。')
  })

  test('a completed action without a translation is never shown as a failure', () => {
    const action = { type: 'train-domain', domain: 'farm' } as const
    const result = { message: 'Some brand-new success message.', tone: 'success' as const }
    expect(feedbackText('tc', action, result)).toBe('已完成。')
    expect(feedbackText('en', action, result)).toBe('Some brand-new success message.')
    expect(localizeFarmMessage('tc', 'Some brand-new failure.')).toBe('未能完成操作，請再試一次。')
  })
})
