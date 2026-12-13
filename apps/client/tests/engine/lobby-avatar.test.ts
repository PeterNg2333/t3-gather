import { expect, test } from 'vitest'
import {
  chairAction,
  fabricTint,
  lobbyPlacement,
  lobbyPose,
} from '@/engine/scenes/lobby-avatar.helper.ts'
import { sortDepth } from '@/engine/scenes/lobby-layout.helper.ts'
import type { ArenaFrame } from '@/shared/lobby/arena/arena-life.helper.ts'
import type { LobbyEntity } from '@/engine/types.ts'

test.each([true, false])('Arena poses fall and stand over the same tile with sheet=%s', (sheet) => {
  const entity: LobbyEntity = {
    id: 'bob',
    spec: { presetId: 'avatar-3' },
    motion: { px: 23, py: 27, moving: false, facing: 'left', frame: 0 },
  }
  const pose = (phase: ArenaFrame['phase'], elapsedMs: number, reduced = false) =>
    lobbyPose({ ...entity, arenaFrame: { phase, elapsedMs, seconds: 0, reduced } }, sheet, 0, 32)
  expect(pose('down', 0).angle).toBe(0)
  expect(pose('down', 155).angle).toBe(43)
  const down = pose('down', 310)
  expect(down.angle).toBe(86)
  expect(Math.abs(down.x)).toBeLessThan(32)
  expect(down.y).toBeLessThan(0)
  expect(pose('down', 2900)).toEqual(down)
  expect(pose('down', 0, true)).toEqual(down)
  expect(pose('revive', 0).angle).toBe(down.angle)
  expect(pose('revive', 0).x).toBeCloseTo(down.x)
  expect(pose('revive', 0).y).toBeCloseTo(down.y)
  expect(pose('revive', 180).angle).toBeCloseTo(10.75)
  expect(pose('revive', 360).angle).toBe(0)
  expect(pose('revive', 360).y).toBeCloseTo(0)
  expect(pose('revive', 0, true).angle).toBe(0)
  entity.motion.facing = 'right'
  expect(pose('down', 310).angle).toBe(-86)
  expect(pose('down', 310).x).toBeCloseTo(-down.x)
})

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
