import { observeViewActivity, readViewActivity } from '@/shared/helpers/view-activity.helper.ts'
import { useEffect, useLayoutEffect, useRef } from 'react'
import {
  advanceAnimalTime,
  animalAnimation,
  type AnimalAnimation,
  type AnimalMotion,
} from '../scene/animal-animation.helper.ts'

interface AnimatedAnimal {
  id: string
  motion: AnimalMotion
  paused: boolean
}
interface AnimationActor extends AnimatedAnimal {
  button: HTMLButtonElement
  elapsedMs: number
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
      const elapsedMs = previous?.elapsedMs ?? Math.max(0, -animal.motion.delay * 1000)
      actors.current.set(animal.id, {
        ...animal,
        button,
        elapsedMs,
        pose: previous?.pose ?? animalAnimation(animal.motion, elapsedMs),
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
        actor.elapsedMs = advanceAnimalTime(actor.elapsedMs, deltaMs, stopped)
        if (!stopped) actor.pose = animalAnimation(actor.motion, actor.elapsedMs)
        const pose = reduced.matches ? animalAnimation(actor.motion, 0) : actor.pose
        const bitmapFrame = reduced.matches ? 0 : pose.frame
        actor.button.style.translate = `${pose.x.toFixed(3)}px ${pose.y.toFixed(3)}px`
        actor.button.style.zIndex = String(Math.round(actor.motion.anchorY + pose.y))
        actor.button.style.setProperty('--animal-facing', String(pose.facing))
        actor.button.style.setProperty('--animal-frame', String(bitmapFrame))
        actor.button.style.setProperty('--animal-action-pose', String(pose.actionPose))
        actor.button.style.setProperty(
          '--animal-tilt',
          `${reduced.matches ? 0 : pose.tilt.toFixed(3)}deg`,
        )
        actor.button.style.setProperty(
          '--animal-lift',
          `${reduced.matches ? 0 : pose.lift.toFixed(3)}px`,
        )
        actor.button.dataset.frame = String(bitmapFrame)
        actor.button.dataset.animationSheet = reduced.matches ? 'walk' : pose.sheet
        actor.button.dataset.animationState = stopped ? 'paused' : pose.state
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
