import type { animalPresentation } from './farm-world.helper.ts'
import {
  ANIMAL_BEHAVIORS,
  animalActionPose,
  animalRestBehavior,
  type AnimalBehavior,
} from './animal-behavior.catalog.ts'

const ANIMAL_WALK_FRAMES = 8
const ANIMAL_ACTION_POSES = 4
type AnimalMotion = ReturnType<typeof animalPresentation>
interface AnimalAnimation {
  x: number
  y: number
  facing: 1 | -1
  frame: number
  state: AnimalBehavior
  sheet: 'walk' | 'action'
  actionPose: number
  tilt: number
  lift: number
}
const advanceAnimalTime = (elapsedMs: number, deltaMs: number, paused: boolean): number =>
  Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0) +
  (paused || !Number.isFinite(deltaMs) ? 0 : deltaMs > 1200 ? 100 : Math.max(0, deltaMs))

const animalAnimation = (motion: AnimalMotion, elapsedMs: number): AnimalAnimation => {
  const duration = Math.max(1000, motion.duration * 1000)
  const time = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0
  const phase = (time % duration) / duration
  const direction = motion.travelX >= 0 ? 1 : -1
  const points = [
    { phase: 0, x: 0, y: 0, facing: direction },
    { phase: 0.08, x: 0, y: 0, facing: direction },
    { phase: 0.25, x: motion.travelX, y: motion.travelY, facing: direction },
    { phase: 0.37, x: motion.travelX, y: motion.travelY, facing: direction },
    { phase: 0.71, x: -motion.travelX, y: motion.travelY * 0.25, facing: -direction },
    { phase: 0.83, x: -motion.travelX, y: motion.travelY * 0.25, facing: -direction },
    { phase: 1, x: 0, y: 0, facing: direction },
  ]
  const segment = Math.min(
    points.length - 2,
    Math.max(0, points.findIndex((point) => point.phase > phase) - 1),
  )
  const from = points[segment]
  const to = points[segment + 1]
  const progress = (phase - from.phase) / (to.phase - from.phase)
  const eased = progress * progress * (3 - 2 * progress)
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  const walking = distance > 0
  const speciesBehavior = ANIMAL_BEHAVIORS[motion.species]
  const behavior = walking
    ? speciesBehavior.movement
    : animalRestBehavior(
        motion.species,
        motion.seed + Math.floor(time / duration) * 3 + segment / 2,
      )
  const feeding = behavior === speciesBehavior.feeding
  const rhythm =
    Math.sin(progress * Math.PI * speciesBehavior.cadence) * Math.sin(progress * Math.PI)
  const stride = Math.max(14, motion.size * 0.24)
  const steps = Math.max(1, Math.round(distance / stride))
  return {
    x: from.x + (to.x - from.x) * eased,
    y: from.y + (to.y - from.y) * eased,
    facing: walking ? (to.x >= from.x ? 1 : -1) : from.facing < 0 ? -1 : 1,
    frame: walking ? Math.floor(eased * steps * ANIMAL_WALK_FRAMES) % ANIMAL_WALK_FRAMES : 0,
    state: behavior,
    sheet: walking || behavior === 'idle' ? 'walk' : 'action',
    actionPose: animalActionPose(behavior),
    tilt: feeding ? rhythm * 2 : behavior === 'stretch' ? Math.sin(progress * Math.PI) * -2 : 0,
    lift:
      behavior === 'hop'
        ? -Math.abs(Math.sin(eased * steps * Math.PI)) * speciesBehavior.hopHeight
        : feeding
          ? -Math.abs(rhythm)
          : walking
            ? -(Math.sin(eased * steps * Math.PI * 2) ** 2) * 1.6
            : -Math.sin(progress * Math.PI) * (behavior === 'look' ? 2 : 1.25),
  }
}

const ANIMAL_REST_BREATH_MS = 2400

const restingAnimalPose = (pose: AnimalAnimation, restMs: number): AnimalAnimation => {
  const time = Number.isFinite(restMs) ? Math.max(0, restMs) : 0
  return {
    ...pose,
    frame: 0,
    state: 'sleep',
    sheet: 'action',
    actionPose: animalActionPose('sleep'),
    tilt: 0,
    lift: -Math.abs(Math.sin((time / ANIMAL_REST_BREATH_MS) * Math.PI)) * 1.5,
  }
}

const reducedMotionPose = (motion: AnimalMotion, resting: boolean): AnimalAnimation => {
  const still = animalAnimation(motion, 0)
  const pose = resting
    ? restingAnimalPose(still, 0)
    : { ...still, frame: 0, sheet: 'walk' as const }
  return { ...pose, tilt: 0, lift: 0 }
}

export {
  ANIMAL_WALK_FRAMES,
  ANIMAL_ACTION_POSES,
  advanceAnimalTime,
  animalAnimation,
  reducedMotionPose,
  restingAnimalPose,
}
export type { AnimalMotion, AnimalAnimation }
