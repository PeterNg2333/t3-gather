import type { Ref } from 'react'
import type { AnimalId } from '../model/types.ts'
import { ANIMAL_WALK_FRAMES, ANIMAL_ACTION_POSES } from '../scene/animal-animation.helper.ts'
import { ANIMAL_WALK_SHEETS } from '../scene/animal-sprites.catalog.ts'
import { ANIMAL_ACTION_SHEETS } from '../scene/animal-actions.catalog.ts'

const FarmAnimalSprite = ({
  species,
  spriteRef,
}: {
  species: AnimalId
  spriteRef?: Ref<HTMLSpanElement>
}) => (
  <span
    ref={spriteRef}
    className="farm-animal-sprite"
    aria-hidden="true"
    data-frame-count={ANIMAL_WALK_FRAMES}
    data-action-pose-count={ANIMAL_ACTION_POSES}
  >
    <img data-animal-sheet="walk" src={ANIMAL_WALK_SHEETS[species]} alt="" draggable={false} />
    <img data-animal-sheet="action" src={ANIMAL_ACTION_SHEETS[species]} alt="" draggable={false} />
  </span>
)

export { FarmAnimalSprite }
