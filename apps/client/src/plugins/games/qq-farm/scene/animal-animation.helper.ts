import type { animalPresentation } from './farm-world.helper.ts'

const ANIMAL_WALK_FRAMES = 8
type AnimalMotion = ReturnType<typeof animalPresentation>
interface AnimalAnimation {
  x: number
  y: number
  facing: 1 | -1
  frame: number
  state: 'walk' | 'idle'
}
const advanceAnimalTime = (elapsedMs: number, deltaMs: number, paused: boolean): number =>
  Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0) +
  (paused || !Number.isFinite(deltaMs) ? 0 : Math.max(0, Math.min(100, deltaMs)))

const animalAnimation = (motion: AnimalMotion, elapsedMs: number): AnimalAnimation => {
  const duration = Math.max(1000, motion.duration * 1000)
  const time = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0
  const phase = (time % duration) / duration
  const direction = motion.travelX >= 0 ? 1 : -1
  const points = [
    { phase: 0, x: 0, y: 0, facing: direction },
    { phase: 0.08, x: 0, y: 0, facing: direction },
    { phase: 0.3, x: motion.travelX, y: motion.travelY, facing: direction },
    { phase: 0.42, x: motion.travelX, y: motion.travelY, facing: direction },
    { phase: 0.66, x: -motion.travelX, y: motion.travelY * 0.25, facing: -direction },
    { phase: 0.78, x: -motion.travelX, y: motion.travelY * 0.25, facing: -direction },
    { phase: 1, x: 0, y: 0, facing: direction },
  ]
  const segment = Math.min(
    points.length - 2,
    Math.max(0, points.findIndex((point) => point.phase > phase) - 1),
  )
  const from = points[segment]
  const to = points[segment + 1]
  const progress = (phase - from.phase) / (to.phase - from.phase)
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  const walking = distance > 0
  const stride = Math.max(14, motion.size * 0.24)
  const steps = Math.max(1, Math.round(distance / stride))
  return {
    x: from.x + (to.x - from.x) * progress,
    y: from.y + (to.y - from.y) * progress,
    facing: walking ? (to.x >= from.x ? 1 : -1) : from.facing < 0 ? -1 : 1,
    frame: walking ? Math.floor(progress * steps * ANIMAL_WALK_FRAMES) % ANIMAL_WALK_FRAMES : 0,
    state: walking ? 'walk' : 'idle',
  }
}

export { ANIMAL_WALK_FRAMES, advanceAnimalTime, animalAnimation }
export type { AnimalMotion, AnimalAnimation }
