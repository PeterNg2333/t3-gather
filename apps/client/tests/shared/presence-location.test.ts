import { expect, test } from 'vitest'
import { PresenceLocationSchema } from '@/shared/data/presence.dto.ts'

test('game activity accepts known operations and rejects invalid names or timestamps', () => {
  const game = { area: 'game', gameId: 'qq-farm', roomId: 'team-farm' }
  for (const action of [
    'plant',
    'water',
    'harvest',
    'care',
    'fish',
    'process',
    'decorate',
    'visit',
  ]) {
    const location = { ...game, activity: { action, until: 9000 } }
    expect(PresenceLocationSchema.parse(location)).toEqual(location)
  }
  for (const action of ['', 'farm-forever', 'unknown', 'Plant'])
    expect(
      PresenceLocationSchema.safeParse({ ...game, activity: { action, until: 9000 } }).success,
    ).toBe(false)
  for (const until of [-1, 0.5, NaN, Infinity])
    expect(
      PresenceLocationSchema.safeParse({ ...game, activity: { action: 'plant', until } }).success,
    ).toBe(false)
  expect(PresenceLocationSchema.parse(game)).toEqual(game)
})
