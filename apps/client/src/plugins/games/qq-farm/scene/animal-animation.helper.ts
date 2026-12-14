import type { animalPresentation } from './farm-world.helper.ts'
import {
  ANIMAL_BEHAVIORS,
  animalActionPose,
  animalRestBehavior,
  type AnimalBehavior,
  type AnimalBehaviorSpec,
} from './animal-behavior.catalog.ts'

const ANIMAL_WALK_FRAMES = 8
const ANIMAL_ACTION_POSES = 4
const ANIMAL_ANIMATION_TIMING = {
  restBreathMs: 2400,
  maxFrameDeltaMs: 1200,
  clampedResumeDeltaMs: 100,
} as const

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

interface RoutePoint {
  phase: number
  x: number
  y: number
  facing: 1 | -1
}

const clampDeltaMs = (deltaMs: number, paused: boolean): number => {
  if (paused || !Number.isFinite(deltaMs)) return 0
  if (deltaMs > ANIMAL_ANIMATION_TIMING.maxFrameDeltaMs) {
    return ANIMAL_ANIMATION_TIMING.clampedResumeDeltaMs
  }
  return Math.max(0, deltaMs)
}

const advanceAnimalTime = (elapsedMs: number, deltaMs: number, paused: boolean): number => {
  const base = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0
  return base + clampDeltaMs(deltaMs, paused)
}

const routePointsFor = (motion: AnimalMotion): readonly RoutePoint[] => {
  const direction: 1 | -1 = motion.travelX >= 0 ? 1 : -1
  const reverse: 1 | -1 = direction === 1 ? -1 : 1
  return [
    { phase: 0, x: 0, y: 0, facing: direction },
    { phase: 0.08, x: 0, y: 0, facing: direction },
    { phase: 0.25, x: motion.travelX, y: motion.travelY, facing: direction },
    { phase: 0.37, x: motion.travelX, y: motion.travelY, facing: direction },
    { phase: 0.71, x: -motion.travelX, y: motion.travelY * 0.25, facing: reverse },
    { phase: 0.83, x: -motion.travelX, y: motion.travelY * 0.25, facing: reverse },
    { phase: 1, x: 0, y: 0, facing: direction },
  ]
}

const resolveAnimalFacing = (walking: boolean, from: RoutePoint, to: RoutePoint): 1 | -1 => {
  if (walking) {
    return to.x >= from.x ? 1 : -1
  }
  return from.facing < 0 ? -1 : 1
}

const resolveAnimalTilt = (
  behavior: AnimalBehavior,
  feeding: boolean,
  rhythm: number,
  progress: number,
): number => {
  if (feeding) return rhythm * 2
  if (behavior === 'stretch') return Math.sin(progress * Math.PI) * -2
  return 0
}

const resolveAnimalLift = ({
  behavior,
  feeding,
  walking,
  eased,
  steps,
  progress,
  rhythm,
  speciesBehavior,
}: {
  behavior: AnimalBehavior
  feeding: boolean
  walking: boolean
  eased: number
  steps: number
  progress: number
  rhythm: number
  speciesBehavior: AnimalBehaviorSpec
}): number => {
  if (behavior === 'hop') {
    return -Math.abs(Math.sin(eased * steps * Math.PI)) * speciesBehavior.hopHeight
  }
  if (feeding) {
    return -Math.abs(rhythm)
  }
  if (walking) {
    return -(Math.sin(eased * steps * Math.PI * 2) ** 2) * 1.6
  }
  const restScale = behavior === 'look' ? 2 : 1.25
  return -Math.sin(progress * Math.PI) * restScale
}

const animalAnimation = (motion: AnimalMotion, elapsedMs: number): AnimalAnimation => {
  const duration = Math.max(1000, motion.duration * 1000)
  const time = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0
  const phase = (time % duration) / duration
  const points = routePointsFor(motion)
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
    facing: resolveAnimalFacing(walking, from, to),
    frame: walking ? Math.floor(eased * steps * ANIMAL_WALK_FRAMES) % ANIMAL_WALK_FRAMES : 0,
    state: behavior,
    sheet: walking || behavior === 'idle' ? 'walk' : 'action',
    actionPose: animalActionPose(behavior),
    tilt: resolveAnimalTilt(behavior, feeding, rhythm, progress),
    lift: resolveAnimalLift({
      behavior,
      feeding,
      walking,
      eased,
      steps,
      progress,
      rhythm,
      speciesBehavior,
    }),
  }
}

const restingAnimalPose = (pose: AnimalAnimation, restMs: number): AnimalAnimation => {
  const time = Number.isFinite(restMs) ? Math.max(0, restMs) : 0
  return {
    ...pose,
    frame: 0,
    state: 'sleep',
    sheet: 'action',
    actionPose: animalActionPose('sleep'),
    tilt: 0,
    lift: -Math.abs(Math.sin((time / ANIMAL_ANIMATION_TIMING.restBreathMs) * Math.PI)) * 1.5,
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
