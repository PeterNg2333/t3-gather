import { useState } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import pastureUrl from '../assets/pasture-scene.webp?url'
import { ANIMAL_CATALOG } from '../model/pasture.catalog.ts'
import { pastureHazards } from '../model/pasture.helper.ts'
import {
  animalStatus,
  projectProduction,
  pastureCollectionFits,
} from '../model/production-view.helper.ts'
import { PASTURE_ANCHORS, type WorldPoint } from '../scene/production-layout.helper.ts'
import type { Enclosure } from '../model/types.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { FarmTextKey } from '../model/locale.helper.ts'
import { FarmProductionContext } from './FarmProductionContext.tsx'
import { FarmProductionToolbar, FarmSceneTool } from './FarmProductionToolbar.tsx'
import {
  FarmAnimalCare,
  FarmCatCare,
  FarmEnclosureCare,
  FarmPastureStock,
  FarmFodderControls,
} from './FarmPastureContext.tsx'
import { FarmPastureShopModal } from './FarmPastureShopModal.tsx'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

type Selection =
  | { kind: 'animal'; id: string; point: WorldPoint }
  | { kind: 'cat' | 'fodder' | 'stock' | 'shop' }
  | { kind: 'enclosure'; enclosure: Enclosure }
const FarmPastureEnclosure = ({
  overlay,
  stock,
  enclosure,
  select,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  enclosure: Enclosure
  select: (selection: Selection) => void
}) => {
  const { t } = useFarmLocale()
  const animals = stock.animals.filter((animal) => animal.enclosure === enclosure)
  const capacity = (enclosure === 'pen' ? stock.penLevel : stock.nestLevel) * 2
  return (
    <section aria-label={t(enclosure)}>
      <button
        className={`farm-enclosure-badge farm-enclosure-${enclosure}`}
        type="button"
        onClick={() => select({ kind: 'enclosure', enclosure })}
      >
        {t('enclosureCapacity', { name: t(enclosure), used: animals.length, capacity })}
      </button>
      {animals.map((animal, index) => {
        const anchor = PASTURE_ANCHORS[enclosure][index]
        const status = animalStatus(animal, stock, overlay.now)
        return (
          <button
            key={animal.id}
            type="button"
            className="farm-world-animal"
            style={{
              left: anchor.x,
              top: anchor.y,
              zIndex: Math.round(anchor.y),
              animationDelay: `${index * -0.7}s`,
            }}
            data-species={animal.species}
            data-stage={status.stage}
            data-paused={status.paused}
            aria-label={t(animal.species)}
            title={`${t(animal.species)} · ${t(status.stage)}`}
            onClick={() => select({ kind: 'animal', id: animal.id, point: anchor })}
          >
            <img src={FARM_ASSET_URLS[`actor-${animal.species}`]} alt="" />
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
              {animal.readyBatches
                ? '✓'
                : status.paused
                  ? '!'
                  : status.stage === 'harvestable'
                    ? '★'
                    : t(status.stage)}
            </span>
          </button>
        )
      })}
    </section>
  )
}
const selectionTitle = (selected: Selection): FarmTextKey => {
  switch (selected.kind) {
    case 'enclosure':
      return selected.enclosure
    case 'cat':
      return 'catCare'
    case 'fodder':
      return 'addFodder'
    case 'stock':
      return 'animalStock'
    default:
      return 'animalShop'
  }
}
const selectionPoint = (selected: Selection): WorldPoint => {
  switch (selected.kind) {
    case 'animal':
      return selected.point
    case 'cat':
      return { x: 1040, y: 520 }
    case 'fodder':
      return { x: 570, y: 490 }
    default:
      return { x: 640, y: 320 }
  }
}
const FarmPastureSelection = ({
  overlay,
  stock,
  selected,
  onClose,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  selected: Selection
  onClose: () => void
}) => {
  const { t } = useFarmLocale()
  const selectedAnimal =
    selected.kind === 'animal'
      ? stock.animals.find((animal) => animal.id === selected.id)
      : undefined
  if (selected.kind === 'animal' && !selectedAnimal) return null
  return (
    <FarmProductionContext
      key={
        selected.kind === 'animal'
          ? selected.id
          : selected.kind === 'enclosure'
            ? selected.enclosure
            : selected.kind
      }
      overlay={overlay}
      title={t(selectedAnimal?.species ?? selectionTitle(selected))}
      point={selectionPoint(selected)}
      onClose={onClose}
    >
      {selected.kind === 'animal' && selectedAnimal && (
        <FarmAnimalCare overlay={overlay} stock={stock} animal={selectedAnimal} />
      )}
      {selected.kind === 'cat' && <FarmCatCare overlay={overlay} stock={stock} />}
      {selected.kind === 'enclosure' && (
        <FarmEnclosureCare overlay={overlay} stock={stock} enclosure={selected.enclosure} />
      )}
      {selected.kind === 'fodder' && <FarmFodderControls overlay={overlay} stock={stock} />}
      {selected.kind === 'shop' && <FarmPastureShopModal overlay={overlay} stock={stock} />}
      {selected.kind === 'stock' && <FarmPastureStock overlay={overlay} stock={stock} />}
    </FarmProductionContext>
  )
}
const FarmPastureView = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  const [selected, select] = useState<Selection | null>(null)
  const stock = projectProduction(overlay.viewedFarm, overlay.now)
  const hazards = pastureHazards(stock, overlay.now)
  const busy = overlay.snapshot.busy || !overlay.myFarm || !overlay.viewedFarm
  const ready = stock.animals.some((animal) => animal.readyBatches > 0)
  const collectFull = !pastureCollectionFits(stock)
  const dispatchHazard = (type: 'swat-mosquito' | 'sweep-poop') =>
    overlay.dispatch({ type, ownerId: overlay.snapshot.ownerId })
  return (
    <div
      className="farm-production-world"
      aria-label={t('pastureAnimalArea')}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) select(null)
      }}
    >
      <img className="farm-production-background" src={pastureUrl} alt="" />
      {(['pen', 'nest'] as const).map((enclosure) => (
        <FarmPastureEnclosure
          key={enclosure}
          overlay={overlay}
          stock={stock}
          enclosure={enclosure}
          select={select}
        />
      ))}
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
      {Array.from({ length: hazards.mosquitoes }, (_, index) => (
        <button
          key={`m-${index}`}
          className="farm-pasture-hazard"
          type="button"
          style={{ left: 640, top: 305 + index * 66 }}
          aria-label={t('swatMosquito')}
          disabled={busy}
          onClick={() => dispatchHazard('swat-mosquito')}
        >
          <img src={FARM_ASSET_URLS['icon-mosquito']} alt="" />
        </button>
      ))}
      {Array.from({ length: hazards.poop }, (_, index) => (
        <button
          key={`p-${index}`}
          className="farm-pasture-hazard"
          type="button"
          style={{ left: 205 + index * 110, top: 535 }}
          aria-label={t('sweepPoop')}
          disabled={busy || stock.poop >= 999}
          onClick={() => dispatchHazard('sweep-poop')}
        >
          <img src={FARM_ASSET_URLS['icon-poop']} alt="" />
        </button>
      ))}
      <FarmProductionToolbar overlay={overlay}>
        {overlay.own && (
          <FarmSceneTool
            asset="tool-shop"
            label={t('animalShop')}
            onClick={() => select({ kind: 'shop' })}
          />
        )}
        <FarmSceneTool
          asset="icon-fodder"
          label={t('addFodder')}
          onClick={() => select({ kind: 'fodder' })}
        />
        <FarmSceneTool
          asset="tool-swatter"
          label={t('swatMosquito')}
          disabled={busy || hazards.mosquitoes === 0}
          onClick={() => dispatchHazard('swat-mosquito')}
        />
        <FarmSceneTool
          asset="tool-broom"
          label={t('sweepPoop')}
          disabled={busy || hazards.poop === 0 || stock.poop >= 999}
          onClick={() => dispatchHazard('sweep-poop')}
        />
        {overlay.own && (
          <FarmSceneTool
            asset="tool-harvest-all"
            label={t('collectAllPasture')}
            disabled={busy || !ready || collectFull}
            onClick={() => overlay.dispatch({ type: 'collect-all-pasture' })}
          />
        )}
        <FarmSceneTool
          asset="basket"
          label={t('animalStock')}
          onClick={() => select({ kind: 'stock' })}
        />
      </FarmProductionToolbar>
      {selected && (
        <FarmPastureSelection
          overlay={overlay}
          stock={stock}
          selected={selected}
          onClose={() => select(null)}
        />
      )}
    </div>
  )
}
export { FarmPastureView }
