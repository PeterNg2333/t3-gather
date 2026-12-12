import { expect, test } from 'vitest'
import { chairAction, fabricTint, lobbyPlacement } from '@/engine/scenes/lobby-avatar.helper.ts'
import { sortDepth } from '@/engine/scenes/lobby-layout.helper.ts'

test('Office work uses a chair or typing clip without implicitly starting farm work', () => {
  expect(chairAction()).toBe('idle')
  expect(chairAction('working')).toBe('idle')
  expect(chairAction('seated', { clips: { sit: {} } })).toBe('sit')
  expect(chairAction('working', { clips: { sit: {} }, eventAliases: { working: 'farm' } })).toBe(
    'sit',
  )
  expect(chairAction('working', { clips: { working: {} } })).toBe('working')
  expect(
    chairAction('working', { clips: { typing: {} }, eventAliases: { working: 'typing' } }),
  ).toBe('working')
  expect(chairAction('watering')).toBe('watering')
})

test('chairs cover a seated back, then release the pose and depth on the first step', () => {
  const motion = { px: 17, py: 9, moving: false, facing: 'up', frame: 0 } as const
  const back = lobbyPlacement({ action: 'working', motion }, 24)
  const front = lobbyPlacement({ action: 'working', motion: { ...motion, facing: 'down' } }, 24)
  const walking = lobbyPlacement({ action: 'working', motion: { ...motion, moving: true } }, 24)
  expect(back.depth).toBeLessThan(sortDepth(10))
  expect(front.depth).toBeGreaterThan(sortDepth(10))
  expect(back.seatLift).toBeGreaterThan(front.seatLift)
  expect(front.seatLift).toBeGreaterThan(0)
  expect(walking.seatLift).toBe(0)
  expect(walking.depth).toBeGreaterThan(sortDepth(10))
  expect(fabricTint(0xffffff)).toBe(0xffffff)
  expect(fabricTint(0)).toBeGreaterThan(0)
})
