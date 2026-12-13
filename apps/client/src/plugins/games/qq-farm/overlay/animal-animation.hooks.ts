import { observeViewActivity, readViewActivity } from '@/shared/helpers/view-activity.helper.ts'
import { useEffect, useLayoutEffect, useRef } from 'react'
import {
  advanceAnimalTime,
  animalAnimation,
  reducedMotionPose,
  restingAnimalPose,
  type AnimalAnimation,
  type AnimalMotion,
} from '@/plugins/games/qq-farm/scene/animal-animation.helper.ts'

interface AnimatedAnimal {
  id: string
  motion: AnimalMotion
  paused: boolean
  resting?: boolean
}
interface AnimationActor extends AnimatedAnimal {
  button: HTMLButtonElement
  elapsedMs: number
  restMs: number
  pose: AnimalAnimation
}

const useAnimalAnimation = (animals: readonly AnimatedAnimal[]) => {
  const root = useRef<HTMLDivElement>(null)
  const actors = useRef(new Map<string, AnimationActor>())
  const refresh = useRef<(() => void) | null>(null)
  useLayoutEffect(() => {
    const visible = new Set(animals.map((animal) => animal.id))
    for (const id of actors.current.keys()) if (!visible.has(id)) actors.current.delete(id)
    const nodes = new Map(
      Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[data-animal-id]') ?? []).map(
        (button) => [button.dataset.animalId, button],
      ),
    )
    for (const animal of animals) {
      const button = nodes.get(animal.id)
      if (!button) continue
      const previous = actors.current.get(animal.id)
      const elapsedMs = previous
        ? previous.elapsedMs * (animal.motion.duration / previous.motion.duration)
        : Math.max(0, -animal.motion.delay * 1000)
      const sameRoute =
        previous &&
        previous.motion.travelX === animal.motion.travelX &&
        previous.motion.travelY === animal.motion.travelY
      actors.current.set(animal.id, {
        ...animal,
        button,
        elapsedMs,
        restMs: previous?.restMs ?? 0,
        pose: sameRoute ? previous.pose : animalAnimation(animal.motion, elapsedMs),
      })
    }
    refresh.current?.()
  }, [animals])

  useEffect(() => {
    const animalActors = actors.current
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let previousTime = performance.now()
    let frame: number | null = null
    const paint = (deltaMs: number) => {
      for (const actor of animalActors.values()) {
        const stopped =
          reduced.matches ||
          readViewActivity() !== 'active' ||
          actor.paused ||
          actor.button.matches(':hover') ||
          actor.button.contains(document.activeElement)
        const resting = actor.resting === true
        actor.elapsedMs = advanceAnimalTime(actor.elapsedMs, deltaMs, stopped || resting)
        actor.restMs = advanceAnimalTime(actor.restMs, deltaMs, stopped || !resting)
        if (resting)
          actor.pose = restingAnimalPose(
            animalAnimation(actor.motion, actor.elapsedMs),
            actor.restMs,
          )
        else if (!stopped) actor.pose = animalAnimation(actor.motion, actor.elapsedMs)
        const pose = reduced.matches ? reducedMotionPose(actor.motion, resting) : actor.pose
        actor.button.style.translate = `${pose.x.toFixed(3)}px ${pose.y.toFixed(3)}px`
        actor.button.style.zIndex = String(Math.round(actor.motion.anchorY + pose.y))
        actor.button.style.setProperty('--animal-facing', String(pose.facing))
        actor.button.style.setProperty('--animal-frame', String(pose.frame))
        actor.button.style.setProperty('--animal-action-pose', String(pose.actionPose))
        actor.button.style.setProperty('--animal-tilt', `${pose.tilt.toFixed(3)}deg`)
        actor.button.style.setProperty('--animal-lift', `${pose.lift.toFixed(3)}px`)
        actor.button.dataset.frame = String(pose.frame)
        actor.button.dataset.animationSheet = pose.sheet
        actor.button.dataset.animationState = stopped ? 'paused' : resting ? 'resting' : pose.state
      }
    }
    const tick = (timestamp: number) => {
      frame = null
      paint(timestamp - previousTime)
      previousTime = timestamp
      if (readViewActivity() === 'active' && !reduced.matches) frame = requestAnimationFrame(tick)
    }
    const resume = () => {
      if (frame !== null) cancelAnimationFrame(frame)
      frame = null
      previousTime = performance.now()
      paint(0)
      if (readViewActivity() === 'active' && !reduced.matches) frame = requestAnimationFrame(tick)
    }
    refresh.current = () => paint(0)
    reduced.addEventListener('change', resume)
    const stopActivity = observeViewActivity(resume)
    return () => {
      if (frame !== null) cancelAnimationFrame(frame)
      reduced.removeEventListener('change', resume)
      stopActivity()
      refresh.current = null
      animalActors.clear()
    }
  }, [])
  return root
}

export { useAnimalAnimation }
export type { AnimatedAnimal }
