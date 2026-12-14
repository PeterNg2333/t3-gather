import { useCallback, useMemo, useState } from 'react'
import {
  createAnimalAnimator,
  type AnimatedAnimal,
  type AnimalRefCallback,
} from './animal-animator.service.ts'

interface AnimalAnimationBinding {
  attachWorld: (node: HTMLDivElement | null) => (() => void) | void
  worldElement(): HTMLDivElement | null
  bindAnimal(id: string): AnimalRefCallback
  syncAnimal(animal: AnimatedAnimal): void
  setDragging(id: string, active: boolean): void
}

const useAnimalAnimation = (): AnimalAnimationBinding => {
  const [animator] = useState(createAnimalAnimator)
  return useMemo(
    () => ({
      attachWorld: animator.worldRef,
      worldElement: () => animator.worldElement(),
      bindAnimal: (id: string) => animator.elementRef(id),
      syncAnimal: (animal: AnimatedAnimal) => animator.syncAnimal(animal),
      setDragging: (id: string, active: boolean) => animator.setDragging(id, active),
    }),
    [animator],
  )
}

const useAnimalMotionSync = (
  syncAnimal: ((animal: AnimatedAnimal) => void) | undefined,
  animal: AnimatedAnimal,
) => {
  const { id, motion, paused, resting } = animal
  const { species, seed, size, anchorX, anchorY, travelX, travelY, direction, duration, delay } =
    motion
  return useCallback(
    (node: HTMLElement | null): void => {
      if (!node || !syncAnimal) return
      syncAnimal({
        id,
        paused,
        resting,
        motion: {
          species,
          seed,
          size,
          anchorX,
          anchorY,
          travelX,
          travelY,
          direction,
          duration,
          delay,
        },
      })
    },
    [
      syncAnimal,
      id,
      paused,
      resting,
      species,
      seed,
      size,
      anchorX,
      anchorY,
      travelX,
      travelY,
      direction,
      duration,
      delay,
    ],
  )
}

export { useAnimalAnimation, useAnimalMotionSync }
export type { AnimatedAnimal, AnimalAnimationBinding }
