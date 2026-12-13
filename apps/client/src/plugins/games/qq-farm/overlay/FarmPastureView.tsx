import { useEffect, useState } from 'react'
import { FARM_ASSET_URLS } from '@/plugins/games/qq-farm/assets.manifest.ts'
import pastureUrl from '@/plugins/games/qq-farm/assets/pasture-shared-scene.webp?url'
import { pastureHazards } from '@/plugins/games/qq-farm/model/pasture.helper.ts'
import {
  animalStatus,
  projectProduction,
} from '@/plugins/games/qq-farm/model/production-view.helper.ts'
import type { FarmAction } from '@/plugins/games/qq-farm/model/types.ts'
import { PASTURE_CAT } from '@/plugins/games/qq-farm/scene/production-layout.catalog.ts'
import { pastureLayout } from '@/plugins/games/qq-farm/scene/production-layout.helper.ts'
import { FarmPastureAnimals } from './FarmPastureAnimals.tsx'
import { FarmPastureEffect, FarmPastureHazards } from './FarmPastureHazards.tsx'
import { FarmPastureSelection } from './FarmPastureSelection.tsx'
import { FarmPastureToolbar } from './FarmPastureToolbar.tsx'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { usePastureEffects } from './pasture-effect.hooks.ts'
import { pastureSelectionPoint, type PastureSelection } from './pasture-selection.helper.ts'
import { useFarmLocale } from './locale.context.ts'
import { useAnimalAnimation } from './animal-animation.hooks.ts'

const FarmPastureView = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  const [selected, select] = useState<PastureSelection | null>(null)
  const stock = projectProduction(overlay.viewedFarm, overlay.now)
  const hazards = pastureHazards(stock, overlay.now)
  const busy = overlay.snapshot.busy || !overlay.myFarm || !overlay.viewedFarm
  const selectedId = selected?.kind === 'animal' ? selected.id : undefined
  const layout = pastureLayout(stock.animals, overlay.size)
  const animatedAnimals = [...layout.pen, ...layout.nest].map(({ animal, motion }) => ({
    id: animal.id,
    motion,
    paused: selectedId === animal.id,
    resting: animalStatus(animal, stock, overlay.now).paused,
  }))
  const animationRoot = useAnimalAnimation(animatedAnimals)
  const effects = usePastureEffects({ overlay, stock, hazards, busy, root: animationRoot })
  useEffect(
    () =>
      overlay.channel.on('farm:feedback', ({ action, result }) => {
        if (action.type === 'steal-pasture' || !result.pastureRewards) return
        select((current) =>
          current?.kind === 'animal' &&
          result.pastureRewards?.some((reward) => reward.animalId === current.id)
            ? null
            : current,
        )
      }),
    [overlay.channel],
  )
  const dispatch = (action: FarmAction) =>
    effects.dispatch(action, selected ? pastureSelectionPoint(selected) : { x: 640, y: 320 })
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
        layout={layout}
        farm={overlay.viewedFarm}
        stock={stock}
        now={overlay.now}
        selectedId={selectedId}
        busy={busy}
        own={overlay.own}
        onCollect={(animalId) => dispatch({ type: 'collect-pasture', animalId })}
        onSelect={select}
      />
      <button
        type="button"
        className="farm-world-animal farm-pasture-cat"
        aria-label={t('farmCat')}
        title={t('farmCat')}
        aria-pressed={selected?.kind === 'cat'}
        data-owned={stock.cat}
        style={{
          left: layout.cat.x,
          top: layout.cat.y,
          width: PASTURE_CAT.size,
          height: PASTURE_CAT.size,
          zIndex: Math.round(layout.cat.y),
        }}
        onClick={() => select({ kind: 'cat' })}
      >
        <img src={FARM_ASSET_URLS['actor-cat']} alt="" />
      </button>
      <button
        className="farm-trough"
        type="button"
        aria-label={t('fodderMeter', { n: stock.fodder })}
        title={t('fodderMeter', { n: stock.fodder })}
        onClick={() => select({ kind: 'fodder' })}
      >
        <span data-short={t('feed')}>{t('fodderMeter', { n: stock.fodder })}</span>
        <progress max={1000} value={stock.fodder} aria-label={t('addFodder')} />
      </button>
      <FarmPastureHazards
        layout={layout}
        hazards={hazards}
        busy={busy}
        poop={stock.poop}
        effects={effects}
      />
      <FarmPastureEffect effect={effects.effect} finish={effects.finish} />
      <FarmPastureToolbar
        overlay={overlay}
        stock={stock}
        hazards={hazards}
        busy={busy}
        pending={effects.pending}
        onSelect={select}
        onDispatch={dispatch}
        onClear={(type) => effects.clearHazard(type)}
      />
      <FarmPastureSelection
        overlay={overlay}
        stock={stock}
        selected={selected}
        onClose={() => select(null)}
        onAction={dispatch}
      />
    </div>
  )
}
export { FarmPastureView }
