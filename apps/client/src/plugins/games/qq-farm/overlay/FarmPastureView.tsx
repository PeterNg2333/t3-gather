import { useState } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import pastureUrl from '../assets/pasture-scene.webp?url'
import { pastureHazards } from '../model/pasture.helper.ts'
import { animalStatus, projectProduction } from '../model/production-view.helper.ts'
import { PASTURE_ANCHORS } from '../scene/production-layout.helper.ts'
import { animalPresentation } from '../scene/farm-world.helper.ts'
import { FarmPastureAnimals } from './FarmPastureAnimals.tsx'
import { FarmPastureHazards } from './FarmPastureHazards.tsx'
import { FarmPastureSelection } from './FarmPastureSelection.tsx'
import { FarmPastureToolbar } from './FarmPastureToolbar.tsx'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import type { PastureSelection } from './pasture-selection.helper.ts'
import { useFarmLocale } from './locale.context.ts'
import { useAnimalAnimation } from './animal-animation.hooks.ts'

const FarmPastureView = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  const [selected, select] = useState<PastureSelection | null>(null)
  const stock = projectProduction(overlay.viewedFarm, overlay.now)
  const hazards = pastureHazards(stock, overlay.now)
  const busy = overlay.snapshot.busy || !overlay.myFarm || !overlay.viewedFarm
  const selectedId = selected?.kind === 'animal' ? selected.id : undefined
  const dispatchHazard = (type: 'swat-mosquito' | 'sweep-poop') =>
    overlay.dispatch({ type, ownerId: overlay.snapshot.ownerId })
  const animatedAnimals = (['pen', 'nest'] as const).flatMap((enclosure) =>
    stock.animals
      .filter((animal) => animal.enclosure === enclosure)
      .map((animal, index) => ({
        id: animal.id,
        motion: animalPresentation(animal.species, animal.id, PASTURE_ANCHORS[enclosure][index]),
        paused: busy || animalStatus(animal, stock, overlay.now).paused || selectedId === animal.id,
      })),
  )
  const animationRoot = useAnimalAnimation(animatedAnimals)
  return (
    <div
      ref={animationRoot}
      className="farm-production-world"
      aria-label={t('pastureAnimalArea')}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) select(null)
      }}
    >
      <img className="farm-production-background" src={pastureUrl} alt="" />
      <FarmPastureAnimals
        farm={overlay.viewedFarm}
        stock={stock}
        now={overlay.now}
        selectedId={selectedId}
        onSelect={select}
      />
      <button
        type="button"
        className="farm-world-animal farm-pasture-cat"
        aria-label={t('farmCat')}
        data-owned={stock.cat}
        onClick={() => select({ kind: 'cat' })}
      >
        <img src={FARM_ASSET_URLS['actor-cat']} alt="" />
        <span className="farm-small-bubble">♥</span>
      </button>
      <button
        className="farm-trough"
        type="button"
        aria-label={t('fodderMeter', { n: stock.fodder })}
        onClick={() => select({ kind: 'fodder' })}
      >
        <span>{t('fodderMeter', { n: stock.fodder })}</span>
        <progress max={1000} value={stock.fodder} aria-label={t('addFodder')} />
      </button>
      <FarmPastureHazards
        hazards={hazards}
        busy={busy}
        poop={stock.poop}
        onClear={dispatchHazard}
      />
      <FarmPastureToolbar
        overlay={overlay}
        stock={stock}
        hazards={hazards}
        busy={busy}
        onSelect={select}
        onClear={dispatchHazard}
      />
      <FarmPastureSelection
        overlay={overlay}
        stock={stock}
        selected={selected}
        onClose={() => select(null)}
      />
    </div>
  )
}
export { FarmPastureView }
