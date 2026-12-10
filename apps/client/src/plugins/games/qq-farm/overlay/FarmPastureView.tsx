import { useState, type CSSProperties } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import pastureUrl from '../assets/pasture-shared-scene.webp?url'
import { ANIMAL_CATALOG } from '../model/pasture.catalog.ts'
import { enclosureCapacity, pastureHazards } from '../model/pasture.helper.ts'
import {
  animalStatus,
  projectProduction,
  pastureCollectionFits,
} from '../model/production-view.helper.ts'
import { pastureAnchor, PASTURE_CAT, type WorldPoint } from '../scene/production-layout.helper.ts'
import {
  animalPresentation,
  mosquitoPresentation,
  poopPresentation,
} from '../scene/farm-world.helper.ts'
import { FARM_CANVAS } from '../scene/canvas-layout.helper.ts'
import type { Enclosure, FarmAction } from '../model/types.ts'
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
import { useAnimalAnimation } from './animal-animation.hooks.ts'
import { FarmAnimalSprite } from './FarmAnimalSprite.tsx'
import { FarmTrainingPanel } from './FarmTrainingPanel.tsx'
import { pastureHazardSlots } from '../scene/pasture-feedback.helper.ts'

type Selection =
  | { kind: 'animal'; id: string; point: WorldPoint }
  | { kind: 'cat' | 'fodder' | 'stock' | 'shop' | 'training' }
  | { kind: 'enclosure'; enclosure: Enclosure }
type PastureEffectAction = Extract<
  FarmAction,
  {
    type:
      'swat-mosquito' | 'sweep-poop' | 'collect-pasture' | 'collect-all-pasture' | 'harvest-animal'
  }
>
interface PastureEffect {
  key: number
  type: PastureEffectAction['type']
  points: readonly WorldPoint[]
  hazardIndex?: number
  hazardCount?: number
  hazardSlots?: readonly number[]
  previousNotice: FarmOverlayModel['notice']
  clearedAt: number
}
const FarmPastureView = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  const [selected, select] = useState<Selection | null>(null)
  const [effect, setEffect] = useState<PastureEffect | null>(null)
  const stock = projectProduction(overlay.viewedFarm, overlay.now)
  const hazards = pastureHazards(stock, overlay.now)
  const busy = overlay.snapshot.busy || !overlay.myFarm || !overlay.viewedFarm
  const ready = stock.animals.some((animal) => animal.readyBatches > 0)
  const collectFull = !pastureCollectionFits(stock)
  const selectedAnimal =
    selected?.kind === 'animal'
      ? stock.animals.find((animal) => animal.id === selected.id)
      : undefined
  const title =
    selected?.kind === 'animal' && selectedAnimal
      ? t(selectedAnimal.species)
      : selected?.kind === 'enclosure'
        ? t(selected.enclosure)
        : selected?.kind === 'cat'
          ? t('catCare')
          : selected?.kind === 'fodder'
            ? t('addFodder')
            : selected?.kind === 'stock'
              ? t('animalStock')
              : selected?.kind === 'training'
                ? t('training')
                : t('animalShop')
  const point =
    selected?.kind === 'animal'
      ? selected.point
      : selected?.kind === 'cat'
        ? PASTURE_CAT
        : selected?.kind === 'fodder'
          ? { x: 165, y: 520 }
          : { x: 640, y: 320 }
  const animatedAnimals = (['pen', 'nest'] as const).flatMap((enclosure) =>
    stock.animals
      .filter((animal) => animal.enclosure === enclosure)
      .map((animal, index) => ({
        id: animal.id,
        motion: animalPresentation(animal.species, animal.id, pastureAnchor(enclosure, index)),
        paused:
          busy ||
          animalStatus(animal, stock, overlay.now).paused ||
          (selected?.kind === 'animal' && selected.id === animal.id),
      })),
  )
  const animationRoot = useAnimalAnimation(animatedAnimals)
  const worldPoint = (element: HTMLElement | null, fallback: WorldPoint): WorldPoint => {
    const bounds = element?.getBoundingClientRect()
    const world = animationRoot.current?.getBoundingClientRect()
    return bounds && world && world.width > 0
      ? {
          x: ((bounds.left + bounds.width / 2 - world.left) * FARM_CANVAS.width) / world.width,
          y: ((bounds.top + bounds.height / 2 - world.top) * FARM_CANVAS.height) / world.height,
        }
      : fallback
  }
  const dispatchWithEffect = (action: FarmAction): void => {
    if (
      action.type === 'collect-pasture' ||
      action.type === 'harvest-animal' ||
      action.type === 'collect-all-pasture'
    ) {
      const animals =
        action.type === 'collect-all-pasture'
          ? stock.animals.filter((animal) => animal.readyBatches > 0)
          : stock.animals.filter((animal) => animal.id === action.animalId)
      setEffect({
        key: (effect?.key ?? 0) + 1,
        type: action.type,
        previousNotice: overlay.notice,
        clearedAt: 0,
        points: animals.map((animal) =>
          worldPoint(
            animationRoot.current?.querySelector<HTMLButtonElement>(
              `[data-animal-id="${animal.id}"]`,
            ) ?? null,
            point,
          ),
        ),
      })
    }
    overlay.dispatch(action)
  }
  const unresolvedHazard =
    effect &&
    effect.previousNotice === overlay.notice &&
    effect.clearedAt ===
      (effect.type === 'sweep-poop' ? stock.poopClearedAt : stock.mosquitoClearedAt)
  const pendingHazard =
    unresolvedHazard && (effect.type === 'sweep-poop' || effect.type === 'swat-mosquito')
  const hazardSlots = (type: 'sweep-poop' | 'swat-mosquito', count: number) =>
    pastureHazardSlots(
      count,
      effect?.type === type && effect.hazardIndex !== undefined
        ? {
            countBefore: effect.hazardCount ?? count,
            slotsBefore: effect.hazardSlots ?? [],
            slot: effect.hazardIndex,
          }
        : undefined,
      !!pendingHazard && effect?.type === type,
      effect?.type === type &&
        effect.previousNotice !== overlay.notice &&
        overlay.notice?.result?.tone === 'error',
    )
  const dispatchHazard = (
    type: 'swat-mosquito' | 'sweep-poop',
    index?: number,
    element?: HTMLButtonElement,
  ): void => {
    if (busy || pendingHazard) return
    const count = type === 'sweep-poop' ? hazards.poop : hazards.mosquitoes
    const slotsBefore = hazardSlots(type, count)
    const hazardIndex = index ?? slotsBefore.at(-1) ?? 0
    const fallback =
      type === 'sweep-poop' ? poopPresentation(hazardIndex) : mosquitoPresentation(hazardIndex)
    const target =
      element ??
      animationRoot.current?.querySelector<HTMLButtonElement>(
        `[data-hazard="${type === 'sweep-poop' ? 'poop' : 'mosquito'}"][data-hazard-index="${hazardIndex}"]`,
      ) ??
      null
    setEffect({
      key: (effect?.key ?? 0) + 1,
      type,
      hazardIndex,
      hazardCount: count,
      hazardSlots: slotsBefore,
      previousNotice: overlay.notice,
      clearedAt: type === 'sweep-poop' ? stock.poopClearedAt : stock.mosquitoClearedAt,
      points: [worldPoint(target, fallback)],
    })
    overlay.dispatch({ type, ownerId: overlay.snapshot.ownerId })
  }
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
      <div
        className="farm-shared-pasture"
        data-enclosure="shared"
        aria-label={t('pastureAnimalArea')}
      >
        {(['pen', 'nest'] as const).map((enclosure) => {
          const animals = stock.animals.filter((animal) => animal.enclosure === enclosure)
          const capacity = enclosureCapacity(overlay.viewedFarm, stock, enclosure)
          return (
            <section key={enclosure} aria-label={t(enclosure)}>
              <button
                className={`farm-enclosure-badge farm-enclosure-${enclosure}`}
                type="button"
                onClick={() => select({ kind: 'enclosure', enclosure })}
              >
                {t('enclosureCapacity', { name: t(enclosure), used: animals.length, capacity })}
              </button>
              {animals.map((animal, index) => {
                const anchor = pastureAnchor(enclosure, index)
                const status = animalStatus(animal, stock, overlay.now)
                const motion = animalPresentation(animal.species, animal.id, anchor)
                return (
                  <button
                    key={animal.id}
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
                    data-selected={selected?.kind === 'animal' && selected.id === animal.id}
                    aria-label={t(animal.species)}
                    title={`${t(animal.species)} · ${t(status.stage)}`}
                    onClick={(event) => {
                      const bounds = event.currentTarget.getBoundingClientRect()
                      const world = event.currentTarget
                        .closest('.farm-production-world')
                        ?.getBoundingClientRect()
                      const point =
                        world && world.width > 0
                          ? {
                              x:
                                ((bounds.left + bounds.width / 2 - world.left) *
                                  FARM_CANVAS.width) /
                                world.width,
                              y: ((bounds.bottom - world.top) * FARM_CANVAS.height) / world.height,
                            }
                          : anchor
                      select({ kind: 'animal', id: animal.id, point })
                    }}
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
                        '!'
                      ) : status.stage === 'harvestable' ? (
                        '★'
                      ) : (
                        t(status.stage)
                      )}
                    </span>
                  </button>
                )
              })}
            </section>
          )
        })}
      </div>
      <button
        type="button"
        className="farm-world-animal farm-pasture-cat"
        aria-label={t('farmCat')}
        title={t('farmCat')}
        aria-pressed={selected?.kind === 'cat'}
        data-owned={stock.cat}
        style={{
          left: PASTURE_CAT.x,
          top: PASTURE_CAT.y,
          width: PASTURE_CAT.size,
          height: PASTURE_CAT.size,
          zIndex: PASTURE_CAT.y,
        }}
        onClick={() => select({ kind: 'cat' })}
      >
        <img src={FARM_ASSET_URLS['actor-cat']} alt="" />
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
      {hazardSlots('swat-mosquito', hazards.mosquitoes).map((index) => {
        const flight = mosquitoPresentation(index)
        return (
          <button
            key={`m-${index}`}
            className="farm-pasture-hazard farm-pasture-mosquito"
            data-hazard="mosquito"
            data-hazard-index={index}
            data-clearing={
              pendingHazard && effect.type === 'swat-mosquito' && effect.hazardIndex === index
            }
            data-fly={index}
            type="button"
            style={
              {
                left: flight.x,
                top: flight.y,
                '--fly-travel-x': `${flight.travelX}px`,
                '--fly-travel-y': `${flight.travelY}px`,
                '--fly-duration': `${flight.duration}s`,
                '--fly-delay': `${flight.delay}s`,
              } as CSSProperties
            }
            aria-label={t('swatMosquito')}
            title={t('swatMosquito')}
            disabled={busy || !!pendingHazard}
            onClick={(event) => dispatchHazard('swat-mosquito', index, event.currentTarget)}
          >
            <img className="farm-mosquito-body" src={FARM_ASSET_URLS['icon-mosquito']} alt="" />
            <img className="farm-mosquito-wings" src={FARM_ASSET_URLS['icon-mosquito']} alt="" />
          </button>
        )
      })}
      {hazardSlots('sweep-poop', hazards.poop).map((index) => (
        <button
          key={`p-${index}`}
          className="farm-pasture-hazard"
          data-hazard="poop"
          data-hazard-index={index}
          data-clearing={
            pendingHazard && effect.type === 'sweep-poop' && effect.hazardIndex === index
          }
          type="button"
          style={{ left: poopPresentation(index).x, top: poopPresentation(index).y }}
          aria-label={t('sweepPoop')}
          disabled={busy || !!pendingHazard || stock.poop >= 999}
          onClick={(event) => dispatchHazard('sweep-poop', index, event.currentTarget)}
        >
          <img src={FARM_ASSET_URLS['icon-poop']} alt="" />
        </button>
      ))}
      {effect &&
        effect.points.map((position, index) => (
          <span
            key={`${effect.key}-${index}`}
            className="farm-pasture-action-effect"
            data-effect={effect.type}
            style={{ left: position.x, top: position.y }}
            aria-hidden="true"
          >
            <img
              src={
                FARM_ASSET_URLS[
                  effect.type === 'sweep-poop'
                    ? 'tool-broom'
                    : effect.type === 'swat-mosquito'
                      ? 'tool-swatter'
                      : 'basket'
                ]
              }
              alt=""
            />
            <i>✦</i>
            <i>✦</i>
            <i>✦</i>
          </span>
        ))}
      <FarmProductionToolbar overlay={overlay}>
        {overlay.own && (
          <FarmSceneTool
            asset="tool-harvest-all"
            label={t('collectAllPasture')}
            hint={t('hintCollect')}
            disabled={busy || !ready || collectFull}
            disabledReason={t(
              busy ? 'actionBusy' : collectFull ? 'inventoryFull' : 'noPastureReady',
            )}
            onClick={() => dispatchWithEffect({ type: 'collect-all-pasture' })}
          />
        )}
        <FarmSceneTool
          asset="icon-fodder"
          label={t('addFodder')}
          onClick={() => select({ kind: 'fodder' })}
        />
        {overlay.own && (
          <FarmSceneTool
            asset="tool-shop"
            label={t('animalShop')}
            onClick={() => select({ kind: 'shop' })}
          />
        )}
        {overlay.own && (
          <FarmSceneTool
            asset="icon-upgrade"
            label={t('training')}
            onClick={() => select({ kind: 'training' })}
          />
        )}
        <FarmSceneTool
          asset="basket"
          label={t('animalStock')}
          onClick={() => select({ kind: 'stock' })}
        />
        <FarmSceneTool
          asset="tool-swatter"
          label={t('swatMosquito')}
          disabled={busy || !!pendingHazard || hazards.mosquitoes === 0}
          disabledReason={t(busy ? 'actionBusy' : 'noMosquitoes')}
          onClick={() => dispatchHazard('swat-mosquito')}
        />
        <FarmSceneTool
          asset="tool-broom"
          label={t('sweepPoop')}
          disabled={busy || !!pendingHazard || hazards.poop === 0 || stock.poop >= 999}
          disabledReason={t(busy ? 'actionBusy' : stock.poop >= 999 ? 'inventoryFull' : 'noPoop')}
          onClick={() => dispatchHazard('sweep-poop')}
        />
      </FarmProductionToolbar>
      {selected && (selected.kind !== 'animal' || selectedAnimal) && (
        <FarmProductionContext
          key={
            selected.kind === 'animal'
              ? selected.id
              : selected.kind === 'enclosure'
                ? selected.enclosure
                : selected.kind
          }
          overlay={overlay}
          title={title}
          point={point}
          onClose={() => select(null)}
        >
          {selected.kind === 'animal' && selectedAnimal && (
            <FarmAnimalCare
              overlay={overlay}
              stock={stock}
              animal={selectedAnimal}
              onAction={dispatchWithEffect}
            />
          )}
          {selected.kind === 'cat' && <FarmCatCare overlay={overlay} stock={stock} />}
          {selected.kind === 'enclosure' && (
            <FarmEnclosureCare overlay={overlay} stock={stock} enclosure={selected.enclosure} />
          )}
          {selected.kind === 'fodder' && <FarmFodderControls overlay={overlay} stock={stock} />}
          {selected.kind === 'shop' && <FarmPastureShopModal overlay={overlay} stock={stock} />}
          {selected.kind === 'stock' && <FarmPastureStock overlay={overlay} stock={stock} />}
          {selected.kind === 'training' && <FarmTrainingPanel overlay={overlay} domain="pasture" />}
        </FarmProductionContext>
      )}
    </div>
  )
}
export { FarmPastureView }
