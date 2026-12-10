import { expect, test } from 'vitest'
import { ANIMAL_IDS } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { animalPresentation } from '@/plugins/games/qq-farm/scene/farm-world.helper.ts'
import {
  animalAnimation,
  ANIMAL_ACTION_POSES,
} from '@/plugins/games/qq-farm/scene/animal-animation.helper.ts'
import {
  ANIMAL_BEHAVIORS,
  animalActionPose,
  animalRestBehavior,
} from '@/plugins/games/qq-farm/scene/animal-behavior.catalog.ts'
import { ANIMAL_ACTION_SHEETS } from '@/plugins/games/qq-farm/scene/animal-actions.catalog.ts'

test.each(ANIMAL_IDS)(
  '%s cycles through feeding, sleep, stretch, look and idle locally',
  (species) => {
    const motion = animalPresentation(species, `animal-${species}`, { x: 500, y: 480 })
    const states = new Set<string>()
    const poses = new Set<number>()
    for (let cycle = 0; cycle < 5; cycle++) {
      for (const phase of [0.04, 0.31, 0.77]) {
        const state = animalAnimation(motion, (cycle + phase) * motion.duration * 1000)
        expect(state.x).toBeGreaterThanOrEqual(-Math.abs(motion.travelX))
        expect(state.x).toBeLessThanOrEqual(Math.abs(motion.travelX))
        expect(state.actionPose).toBeGreaterThanOrEqual(0)
        expect(state.actionPose).toBeLessThan(ANIMAL_ACTION_POSES)
        states.add(state.state)
        if (state.sheet === 'action') poses.add(state.actionPose)
      }
    }
    expect(states).toEqual(
      new Set([ANIMAL_BEHAVIORS[species].feeding, 'sleep', 'stretch', 'look', 'idle']),
    )
    expect(poses).toEqual(new Set([0, 1, 2, 3]))
    expect(ANIMAL_ACTION_SHEETS[species]).toContain(`actor-${species}-actions.webp`)
  },
)

test('action pose mapping and species feeding reflect actual generated poses', () => {
  for (const species of ANIMAL_IDS)
    expect(animalActionPose(ANIMAL_BEHAVIORS[species].feeding)).toBe(0)
  expect(animalActionPose('sleep')).toBe(1)
  expect(animalActionPose('stretch')).toBe(2)
  expect(animalActionPose('look')).toBe(3)
  expect(animalRestBehavior('cow', Number.NaN)).toBe('graze')
  expect(animalRestBehavior('cow', Number.POSITIVE_INFINITY)).toBe('graze')
  expect(new Set(Object.values(ANIMAL_ACTION_SHEETS)).size).toBe(18)
})
