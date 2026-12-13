import type { CSSProperties } from 'react'
import { ANIMAL_CATALOG } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import type { ReadyProduction } from '@/plugins/games/qq-farm/model/production.helper.ts'
import { animalStatus } from '@/plugins/games/qq-farm/model/production-view.helper.ts'
import { enclosureCapacity } from '@/plugins/games/qq-farm/model/pasture.helper.ts'
import type { Enclosure, PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'
import type {
  pastureLayout,
  PasturePlacement,
} from '@/plugins/games/qq-farm/scene/production-layout.helper.ts'
import { FarmAnimalSprite } from './FarmAnimalSprite.tsx'
import { FarmHungryIcon } from './FarmHungryIcon.tsx'
import { animalSelectionPoint, type PastureSelection } from './pasture-selection.helper.ts'
import { useFarmLocale } from './locale.context.ts'

interface PastureAnimalsProps {
  layout: ReturnType<typeof pastureLayout>
  farm: PlayerFarm | undefined
  stock: ReadyProduction
  now: number
  selectedId: string | undefined
  onSelect: (selection: PastureSelection) => void
}
const FarmPastureAnimal = ({
  animal,
  anchor,
  motion,
  stock,
  now,
  selectedId,
  onSelect,
}: PastureAnimalsProps & PasturePlacement) => {
  const { t } = useFarmLocale()
  const status = animalStatus(animal, stock, now)
  return (
    <button
      type="button"
      className="farm-world-animal"
      style={
        {
          left: anchor.x,
          top: anchor.y,
          zIndex: Math.round(anchor.y),
          '--animal-size': `${motion.size}px`,
          '--animal-frame': 0,
          '--animal-facing': 1,
        } as CSSProperties
      }
      data-species={animal.species}
      data-animal-id={animal.id}
      data-animation-state="idle"
      data-frame="0"
      data-stage={status.stage}
      data-paused={status.paused}
      data-ready={animal.readyBatches > 0}
      data-selected={selectedId === animal.id}
      aria-label={t(animal.species)}
      title={`${t(animal.species)} · ${t(status.stage)}`}
      onClick={(event) =>
        onSelect({
          kind: 'animal',
          id: animal.id,
          point: animalSelectionPoint(event.currentTarget, anchor),
        })
      }
    >
      <FarmAnimalSprite species={animal.species} />
      <span
        className="farm-small-bubble"
        aria-label={
          animal.readyBatches
            ? t('pastureReady', {
                n:
                  animal.readyBatches * ANIMAL_CATALOG[animal.species].batchQty -
                  (animal.stolenCount ?? 0),
              })
            : status.paused
              ? t('animalPaused')
              : t(status.stage)
        }
      >
        {animal.readyBatches ? (
          <span className="farm-ready-star" aria-hidden="true">
            ★
          </span>
        ) : status.paused ? (
          <FarmHungryIcon />
        ) : status.stage === 'harvestable' ? (
          '★'
        ) : (
          t(status.stage)
        )}
      </span>
    </button>
  )
}
const FarmPastureEnclosure = (props: PastureAnimalsProps & { enclosure: Enclosure }) => {
  const { t } = useFarmLocale()
  const { enclosure } = props
  const animals = props.layout[enclosure]
  const capacity = enclosureCapacity(props.farm, props.stock, enclosure)
  const label = t('enclosureCapacity', { name: t(enclosure), used: animals.length, capacity })
  return (
    <section aria-label={t(enclosure)}>
      <button
        className={`farm-enclosure-badge farm-enclosure-${enclosure}`}
        aria-label={label}
        data-compact-label={`${t(enclosure)}\n${animals.length}/${capacity}`}
        type="button"
        onClick={() => props.onSelect({ kind: 'enclosure', enclosure })}
      >
        {label}
      </button>
      {animals.map((placement) => (
        <FarmPastureAnimal key={placement.animal.id} {...props} {...placement} />
      ))}
    </section>
  )
}
const FarmPastureAnimals = (props: PastureAnimalsProps) => {
  const { t } = useFarmLocale()
  return (
    <div
      className="farm-shared-pasture"
      data-enclosure="shared"
      aria-label={t('pastureAnimalArea')}
    >
      {(['pen', 'nest'] as const).map((enclosure) => (
        <FarmPastureEnclosure key={enclosure} {...props} enclosure={enclosure} />
      ))}
    </div>
  )
}

export { FarmPastureAnimals }
