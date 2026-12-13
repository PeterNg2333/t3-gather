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
  painted?: AnimalAnimation
}

const paintPose = (actor: AnimationActor, pose: AnimalAnimation, state: string) => {
  const { button, painted } = actor
  if (painted?.x !== pose.x || painted.y !== pose.y)
    button.style.translate = `${pose.x.toFixed(2)}px ${pose.y.toFixed(2)}px`
  const depth = String(Math.round(actor.motion.anchorY + pose.y))
  if (button.style.zIndex !== depth) button.style.zIndex = depth
  if (painted?.facing !== pose.facing)
    button.style.setProperty('--animal-facing', String(pose.facing))
  if (painted?.frame !== pose.frame) {
    button.style.setProperty('--animal-frame', String(pose.frame))
    button.dataset.frame = String(pose.frame)
  }
  if (painted?.actionPose !== pose.actionPose)
    button.style.setProperty('--animal-action-pose', String(pose.actionPose))
  if (painted?.tilt !== pose.tilt)
    button.style.setProperty('--animal-tilt', `${pose.tilt.toFixed(2)}deg`)
  if (painted?.lift !== pose.lift)
    button.style.setProperty('--animal-lift', `${pose.lift.toFixed(2)}px`)
  if (painted?.sheet !== pose.sheet) button.dataset.animationSheet = pose.sheet
  if (button.dataset.animationState !== state) button.dataset.animationState = state
  actor.painted = pose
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
        painted: previous?.button === button ? previous.painted : undefined,
      })
    }
    refresh.current?.()
  }, [animals])

  useEffect(() => {
    const animalActors = actors.current
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let previousTime = performance.now()
    let frame: number | null = null
    const world = root.current
    let hovered: HTMLElement | null = null
    let holdUntil = 0
    const point = (event: PointerEvent) => {
      hovered = event.target instanceof Element ? event.target.closest('[data-animal-id]') : null
      holdUntil = performance.now() + 900
    }
    world?.addEventListener('pointermove', point)
    world?.addEventListener('pointerdown', point)
    const paint = (deltaMs: number) => {
      const frozen = reduced.matches || readViewActivity() !== 'active'
      const hold = performance.now() < holdUntil ? hovered : null
      for (const actor of animalActors.values()) {
        const stopped =
          frozen || actor.paused || actor.button === hold || !!actor.button.dataset.dragging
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
        paintPose(actor, pose, stopped ? 'paused' : resting ? 'resting' : pose.state)
      }
    }
    const tick = (timestamp: number) => {
      frame = null
      paint(timestamp - previousTime)
      previousTime = timestamp
      if (animalActors.size && readViewActivity() === 'active' && !reduced.matches)
        frame = requestAnimationFrame(tick)
    }
    const resume = () => {
      if (frame !== null) cancelAnimationFrame(frame)
      frame = null
      previousTime = performance.now()
      paint(0)
      if (animalActors.size && readViewActivity() === 'active' && !reduced.matches)
        frame = requestAnimationFrame(tick)
    }
    refresh.current = () => (frame === null ? resume() : paint(0))
    reduced.addEventListener('change', resume)
    const stopActivity = observeViewActivity(resume)
    return () => {
      if (frame !== null) cancelAnimationFrame(frame)
      reduced.removeEventListener('change', resume)
      world?.removeEventListener('pointermove', point)
      world?.removeEventListener('pointerdown', point)
      stopActivity()
      refresh.current = null
      animalActors.clear()
    }
  }, [])
  return root
}

export { useAnimalAnimation }
export type { AnimatedAnimal }
