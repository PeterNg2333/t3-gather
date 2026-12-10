import type { AnimalId } from '../model/types.ts'
import { ANIMAL_WALK_FRAMES } from '../scene/animal-animation.helper.ts'
import { ANIMAL_WALK_SHEETS } from '../scene/animal-sprites.catalog.ts'

const FarmAnimalSprite = ({ species }: { species: AnimalId }) => (
  <span className="farm-animal-sprite" aria-hidden="true" data-frame-count={ANIMAL_WALK_FRAMES}>
    <img src={ANIMAL_WALK_SHEETS[species]} alt="" draggable={false} />
  </span>
)

export { FarmAnimalSprite }
