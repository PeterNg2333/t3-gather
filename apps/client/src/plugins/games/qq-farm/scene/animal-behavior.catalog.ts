import type { AnimalId } from '../model/types.ts'

type AnimalFeeding = 'peck' | 'graze' | 'sniff' | 'nibble'
type AnimalBehavior = 'walk' | 'hop' | 'idle' | 'sleep' | 'stretch' | 'look' | AnimalFeeding
interface AnimalBehaviorSpec {
  feeding: AnimalFeeding
  movement: 'walk' | 'hop'
  cadence: number
  hopHeight: number
}

const ANIMAL_BEHAVIORS: Readonly<Record<AnimalId, AnimalBehaviorSpec>> = {
  chicken: { feeding: 'peck', movement: 'walk', cadence: 3.4, hopHeight: 0 },
  rabbit: { feeding: 'nibble', movement: 'hop', cadence: 2.6, hopHeight: 7 },
  duck: { feeding: 'peck', movement: 'walk', cadence: 2.8, hopHeight: 0 },
  goose: { feeding: 'peck', movement: 'walk', cadence: 2.4, hopHeight: 0 },
  peacock: { feeding: 'peck', movement: 'walk', cadence: 1.8, hopHeight: 0 },
  swan: { feeding: 'peck', movement: 'walk', cadence: 1.6, hopHeight: 0 },
  cow: { feeding: 'graze', movement: 'walk', cadence: 1.2, hopHeight: 0 },
  sheep: { feeding: 'graze', movement: 'walk', cadence: 1.7, hopHeight: 0 },
  pig: { feeding: 'sniff', movement: 'walk', cadence: 2.2, hopHeight: 0 },
  goat: { feeding: 'graze', movement: 'walk', cadence: 2.1, hopHeight: 0 },
  alpaca: { feeding: 'graze', movement: 'walk', cadence: 1.4, hopHeight: 0 },
  deer: { feeding: 'graze', movement: 'walk', cadence: 1.9, hopHeight: 0 },
  penguin: { feeding: 'sniff', movement: 'walk', cadence: 2.5, hopHeight: 0 },
  turkey: { feeding: 'peck', movement: 'walk', cadence: 2.8, hopHeight: 0 },
  squirrel: { feeding: 'nibble', movement: 'hop', cadence: 3.8, hopHeight: 5 },
  flamingo: { feeding: 'peck', movement: 'walk', cadence: 1.5, hopHeight: 0 },
  horse: { feeding: 'graze', movement: 'walk', cadence: 1.8, hopHeight: 0 },
  elephant: { feeding: 'sniff', movement: 'walk', cadence: 1.1, hopHeight: 0 },
  fox: { feeding: 'sniff', movement: 'walk', cadence: 2.3, hopHeight: 0 },
  raccoon: { feeding: 'nibble', movement: 'walk', cadence: 2.4, hopHeight: 0 },
  crane: { feeding: 'peck', movement: 'walk', cadence: 1.6, hopHeight: 0 },
  panda: { feeding: 'graze', movement: 'walk', cadence: 1.3, hopHeight: 0 },
  giraffe: { feeding: 'graze', movement: 'walk', cadence: 1.4, hopHeight: 0 },
  unicorn: { feeding: 'graze', movement: 'walk', cadence: 1.8, hopHeight: 0 },
}

const animalRestBehavior = (species: AnimalId, sequence: number): AnimalBehavior =>
  [ANIMAL_BEHAVIORS[species].feeding, 'look', 'sleep', 'stretch', 'idle'][
    (Number.isFinite(sequence) ? Math.abs(Math.floor(sequence)) : 0) % 5
  ] as AnimalBehavior

const ACTION_POSE_INDEX: Partial<Readonly<Record<AnimalBehavior, number>>> = {
  sleep: 1,
  stretch: 2,
  look: 3,
}

const animalActionPose = (behavior: AnimalBehavior): number => ACTION_POSE_INDEX[behavior] ?? 0

export { ANIMAL_BEHAVIORS, animalRestBehavior, animalActionPose }
export type { AnimalBehavior, AnimalFeeding, AnimalBehaviorSpec }
