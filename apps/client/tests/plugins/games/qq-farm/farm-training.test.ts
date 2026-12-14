import { describe, expect, test } from 'vitest'
import { CROP_CATALOG, CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { trainingOffer } from '@/plugins/games/qq-farm/model/progression-training.helper.ts'
import { xpForNextLevel } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { FarmRoomStateSchema } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { grantXp } from '@/plugins/games/qq-farm/actions/ledger.helper.ts'
import { feedbackText, localizeFarmMessage } from '@/plugins/games/qq-farm/model/feedback.helper.ts'
import { act, establishedRoom } from './farm-overhaul.fixture.ts'
import { alice, BASE_TIME } from './farm.fixture.ts'

const action = { type: 'train-domain', domain: 'farm', crops: { fodder: 1 }, xp: 4 } as const

describe('bounded training for independent activities', () => {
  test('a full level of previously earned XP can be claimed after the Farm advances', () => {
    const room = establishedRoom()
    const farm = room.players.alice
    farm.level = 3
    farm.coins = 0
    farm.pastureProgress = { level: 2, xp: xpForNextLevel(2) }
    const claim = { ...action, domain: 'pasture', crops: {}, xp: 0 } as const
    const next = act(room, claim)
    expect(next.players.alice.pastureProgress).toMatchObject({ level: 3, xp: 0 })
    expect(next.players.alice.coins).toBe(0)
    expect(() => act(next, claim)).toThrow()
  })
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
      const next = act(room, { ...action, domain, xp: 1 })
      const progress =
        next.players.alice[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress']!
      expect(progress).toMatchObject({ level: 2, xp: 0 })
      expect(trainingOffer(next.players.alice, domain, {}).capped).toBe(true)
      const before = structuredClone(next)
      expect(() => act(next, { ...action, domain, xp: 1 }, BASE_TIME)).toThrow(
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
      expect(trainingOffer(farm, domain, {}).capped).toBe(true)
      farm.level = 6
      expect(trainingOffer(farm, domain, {}).capped).toBe(false)
      grantXp(farm, 1, BASE_TIME, alice, domain)
      expect(farm[domain === 'pasture' ? 'pastureProgress' : 'workshopProgress']).toEqual({
        level: 5,
        xp: 48,
      })
    },
  )

  test.each(CROP_IDS)('%s contributes its full sale price with matching coins', (id) => {
    const room = establishedRoom()
    const farm = room.players.alice
    farm.barn[id] = 1
    const xp = CROP_CATALOG[id].sellPrice
    const next = act(room, { ...action, crops: { [id]: 1 }, xp })
    expect(next.players.alice.barn[id]).toBe(0)
    expect(next.players.alice.coins).toBe(farm.coins - xp)
    expect(next.players.alice.xp).toBe(xp)
  })
  test('mixes crops, crosses multiple levels and ignores legacy daily limits', () => {
    let room = establishedRoom()
    const farm = room.players.alice
    farm.pastureProgress = {
      level: 1,
      xp: 0,
      training: {
        count: 6,
        dayKey: Math.floor((BASE_TIME + 32400000) / 86400000),
        lastAt: BASE_TIME,
        sessionXp: 1,
      },
    }
    farm.barn.ginseng = 8
    const crops = { fodder: 20, ginseng: 8 }
    const xp = 80 + 8 * CROP_CATALOG.ginseng.sellPrice
    const train = { ...action, crops, xp, domain: 'pasture' } as const
    const next = act(room, train)
    expect(next).toEqual(act(room, train))
    expect(next.players.alice.coins).toBe(farm.coins - xp)
    expect(next.players.alice.pastureProgress!.level).toBeGreaterThan(2)
    expect(next.players.alice.barn.ginseng).toBe(0)
    expect(() => act(next, train)).toThrow()
    room = next
    for (let i = 0; i < 10; i++) room = act(room, { ...action, domain: 'pasture' })
    expect(room.players.alice.coins).toBe(farm.coins - xp - 40)
    expect(room.players.alice.barn.fodder).toBe(970)
  })
  test('retains partial crop credit after hitting the cash limit and reloading', () => {
    const room = establishedRoom()
    room.players.alice.coins = 1
    const first = act(room, { ...action, xp: 1 })
    const saved = normalizeRoomState(FarmRoomStateSchema.parse(first), 'alice', BASE_TIME)
    expect(saved.players.alice.trainingCredit).toBe(3)
    saved.players.alice.coins = 10
    const next = act(saved, { ...action, crops: {}, xp: 3 })
    expect(next.players.alice).toMatchObject({ trainingCredit: 0, coins: 7, xp: 4 })
    expect(next.players.alice.barn.fodder).toBe(999)
  })
  test.each([0, -1, 1.5, 1001, Infinity, NaN])(
    'rejects invalid amounts %s without payment',
    (fodder) => {
      const room = establishedRoom()
      const before = structuredClone(room)
      expect(() => act(room, { ...action, crops: { fodder } })).toThrow()
      expect(() => act(room, { ...action, xp: fodder })).toThrow()
      expect(room).toEqual(before)
    },
  )
  test('rejects coins alone, unfunded crops and stale totals', () => {
    const room = establishedRoom()
    expect(() => act(room, { ...action, crops: {} })).toThrow()
    expect(() => act(room, { ...action, xp: 3 })).toThrow()
    room.players.alice.coins = 0
    expect(() => act(room, action)).toThrow(/coins/)
  })
  test('shows training success and every training error in Traditional Chinese', () => {
    const room = establishedRoom()
    room.players.alice.coins = 100_000
    const result = { message: 'Training complete: +9 Farm XP.', tone: 'success' as const }
    expect(feedbackText('tc', action, result)).toBe('訓練完成！農場經驗 +9。')
    expect(
      feedbackText('tc', action, { ...result, message: 'Training complete: +3 Pasture XP.' }),
    ).toBe('訓練完成！牧場經驗 +3。')
    for (const message of [
      'Raise your Farm level before training.',
      'Not enough harvested crops.',
      'Not enough coins for this training session.',
      'Choose a training domain.',
      'Choose a harvested crop.',
    ])
      expect(localizeFarmMessage('tc', message), message).not.toBe('未能完成操作，請再試一次。')
  })

  test('a completed action without a translation is never shown as a failure', () => {
    const result = { message: 'Some brand-new success message.', tone: 'success' as const }
    expect(feedbackText('tc', action, result)).toBe('已完成。')
    expect(feedbackText('en', action, result)).toBe('Some brand-new success message.')
    expect(localizeFarmMessage('tc', 'Some brand-new failure.')).toBe('未能完成操作，請再試一次。')
  })
})
