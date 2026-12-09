import { expect, test } from 'vitest'
import { animalPresentation } from '@/plugins/games/qq-farm/scene/farm-world.helper.ts'
import {
  ANIMAL_WALK_FRAMES,
  advanceAnimalTime,
  animalAnimation,
} from '@/plugins/games/qq-farm/scene/animal-animation.helper.ts'
import { ANIMAL_IDS } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'

test.each(ANIMAL_IDS)(
  '%s advances through all eight poses only while its feet travel',
  (species) => {
    const motion = animalPresentation(species, species, { x: 350, y: 480 })
    const duration = motion.duration * 1000
    const frames = new Set<number>()
    for (let time = 0; time < duration; time += 10) {
      const pose = animalAnimation(motion, time)
      expect(pose.frame).toBeGreaterThanOrEqual(0)
      expect(pose.frame).toBeLessThan(ANIMAL_WALK_FRAMES)
      if (pose.state === 'walk') frames.add(pose.frame)
      else expect(pose.frame).toBe(0)
      expect(Math.abs(pose.x)).toBeLessThanOrEqual(Math.abs(motion.travelX))
      expect(pose.y).toBeGreaterThanOrEqual(motion.travelY)
      expect(pose.y).toBeLessThanOrEqual(0)
    }
    expect(frames.size).toBe(8)
  },
)

test('walking speed has constant ground travel, and facing follows the actual direction', () => {
  const motion = animalPresentation('cow', 'cow', { x: 350, y: 480 })
  const duration = motion.duration * 1000
  const poses = [0.1, 0.15, 0.2, 0.25].map((phase) => animalAnimation(motion, duration * phase))
  expect(poses[1].x - poses[0].x).toBeCloseTo(poses[2].x - poses[1].x)
  expect(poses[2].x - poses[1].x).toBeCloseTo(poses[3].x - poses[2].x)
  for (const phase of [0.15, 0.5, 0.9]) {
    const before = animalAnimation(motion, duration * phase)
    const after = animalAnimation(motion, duration * phase + 10)
    expect(after.facing).toBe(Math.sign(after.x - before.x))
    expect(after.state).toBe('walk')
  }
})

test('the gait clock freezes for pause, selection, pointer focus and reduced motion', () => {
  const motion = animalPresentation('cow', 'cow', { x: 350, y: 480 })
  const time = 1900
  const pose = animalAnimation(motion, time)
  expect(animalAnimation(motion, advanceAnimalTime(time, 100, true))).toEqual(pose)
  expect(advanceAnimalTime(time, 16, false)).toBe(time + 16)
  expect(advanceAnimalTime(time, -20, false)).toBe(time)
  expect(advanceAnimalTime(time, Number.NaN, false)).toBe(time)
  expect(advanceAnimalTime(Number.NaN, 16, true)).toBe(0)
  expect(advanceAnimalTime(time, 60_000, false)).toBe(time + 100)
})

test('all resting intervals have stationary ground positions and a stable resting pose', () => {
  const motion = animalPresentation('goose', 'goose', { x: 930, y: 480 })
  const duration = motion.duration * 1000
  for (const [start, end] of [
    [0, 0.07],
    [0.31, 0.41],
    [0.67, 0.77],
  ]) {
    const a = animalAnimation(motion, duration * start)
    const b = animalAnimation(motion, duration * end)
    expect(a).toEqual(b)
    expect(a.state).toBe('idle')
    expect(a.frame).toBe(0)
  }
})

test('each walking leg completes its last bitmap pose before settling into the resting pose', () => {
  const motion = animalPresentation('cow', 'cow', { x: 350, y: 480 })
  const duration = motion.duration * 1000
  for (const endpoint of [0.3, 0.66, 1]) {
    expect(animalAnimation(motion, duration * endpoint - 1).frame).toBe(7)
    expect(animalAnimation(motion, duration * endpoint).frame).toBe(0)
  }
})
