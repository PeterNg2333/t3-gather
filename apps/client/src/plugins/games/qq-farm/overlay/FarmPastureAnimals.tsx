import type { CSSProperties } from 'react'
import { ANIMAL_CATALOG } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import type { ReadyProduction } from '@/plugins/games/qq-farm/model/production.helper.ts'
import { animalStatus } from '@/plugins/games/qq-farm/model/production-view.helper.ts'
import {
  enclosureCapacity,
  nextEnclosureUpgrade,
} from '@/plugins/games/qq-farm/model/pasture.helper.ts'
import { byproductCount } from '../model/production.helper.ts'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { ANIMAL_GROUNDING } from '@/plugins/games/qq-farm/scene/animal-sprites.catalog.ts'
import { useProduceDrag } from './produce-drag.hooks.ts'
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
  own: boolean
  busy: boolean
  onCollect: (id: string) => void
  onSelect: (selection: PastureSelection) => void
}
const FarmPastureAnimal = ({
  animal,
  anchor,
  motion,
  stock,
  now,
  selectedId,
  own,
  busy,
  onCollect,
  onSelect,
}: PastureAnimalsProps & PasturePlacement) => {
  const { t } = useFarmLocale()
  const status = animalStatus(animal, stock, now)
  const spec = ANIMAL_CATALOG[animal.species]
  const grounding = ANIMAL_GROUNDING[animal.species]
  const quantity = animal.readyBatches * spec.batchQty - (animal.stolenCount ?? 0)
  const canDrag = own && quantity > 0 && byproductCount(stock, spec.byproductId) + quantity <= 999
  const drag = useProduceDrag(animal.enclosure, canDrag && !busy, () => onCollect(animal.id))
  const hint = canDrag ? t('dragProduce', { name: t(animal.enclosure) }) : t(status.stage)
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
          '--animal-walk-foot': `${(grounding.walkFoot * 100).toFixed(1)}%`,
          '--animal-action-foot': `${(grounding.actionFeet[0] * 100).toFixed(1)}%`,
          '--animal-alert-foot': `${(grounding.actionFeet[3] * 100).toFixed(1)}%`,
          '--animal-foot-trim': grounding.walkFoot,
          '--animal-shadow-width': grounding.shadowWidth,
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
      data-draggable={canDrag || undefined}
      data-selected={selectedId === animal.id}
      aria-label={t(animal.species)}
      title={`${t(animal.species)} · ${hint}`}
      {...drag.handlers}
      onClick={(event) => {
        if (event.detail && drag.didDrag()) return
        onSelect({
          kind: 'animal',
          id: animal.id,
          point: animalSelectionPoint(event.currentTarget, anchor),
        })
      }}
    >
      <FarmAnimalSprite species={animal.species} />
      <span
        className="farm-small-bubble"
        aria-label={
          animal.readyBatches
            ? t('pastureReady', { n: quantity })
            : status.paused
              ? t('animalPaused')
              : t(status.stage)
        }
      >
        {animal.readyBatches ? (
          <img src={FARM_ASSET_URLS[`byproduct-${spec.byproductId}`]} alt="" />
        ) : status.paused ? (
          <FarmHungryIcon />
        ) : status.stage === 'harvestable' ? (
          <img src={FARM_ASSET_URLS.coin} alt="" />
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
  const upgrade = props.own && nextEnclosureUpgrade(props.farm, props.stock, enclosure)
  const label = t('enclosureCapacity', { name: t(enclosure), used: animals.length, capacity })
  return (
    <section aria-label={t(enclosure)}>
      <div className="farm-enclosure-target" data-home={enclosure} aria-hidden="true">
        <span>{t('collectPasture')}</span>
      </div>
      <button
        className={`farm-enclosure-badge farm-enclosure-${enclosure}`}
        aria-label={label}
        title={upgrade ? t('upgradeEnclosure', { name: t(enclosure) }) : label}
        data-upgrade={
          upgrade ? (upgrade.locked || !upgrade.affordable ? 'locked' : 'ready') : undefined
        }
        data-home={enclosure}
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
