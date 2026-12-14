import { useState } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import {
  WORKSHOP_RECIPES,
  WORKSHOP_UPGRADES,
  RECIPE_IDS,
  type WorkshopIngredient,
} from '../model/workshop.catalog.ts'
import { farmCountdown } from '../model/locale.helper.ts'
import { getProgress } from '../model/progression.helper.ts'
import { heldIngredient, outputHeld } from '../model/production-view.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { WorkshopRecipeId, PlayerFarm } from '../model/types.ts'
import {
  RECIPE_ASSETS,
  ingredientAsset,
  ingredientName,
  recipeName,
  recipeOutputName,
} from './recipe-display.helper.ts'
import { useFarmLocale } from './locale.context.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'

const FarmIngredientList = ({
  items,
  farm,
  stock,
}: {
  items: readonly WorkshopIngredient[]
  farm: PlayerFarm | undefined
  stock: ReadyProduction
}) => {
  const { locale, t } = useFarmLocale()
  return (
    <ul className="farm-ingredient-list" aria-label={t('recipeIngredients', { name: '' })}>
      {items.map((item) => {
        const held = heldIngredient(farm, stock, item)
        const name = ingredientName(locale, item)
        return (
          <li key={name} data-enough={held >= item.quantity}>
            <img src={FARM_ASSET_URLS[ingredientAsset(item)]} alt="" />
            <span>{name}</span>
            <b>
              {held}/{item.quantity}
            </b>
          </li>
        )
      })}
    </ul>
  )
}
const workshopUpgradeReason = (
  overlay: FarmOverlayModel,
  offer: (typeof WORKSHOP_UPGRADES)[number] | undefined,
  level: number,
  t: ReturnType<typeof useFarmLocale>['t'],
): string => {
  if (overlay.snapshot.busy || !overlay.viewedFarm) return t('actionBusy')
  if (!offer) return ''
  if (level < offer.level) return t('requiresWorkshopLevel', { n: offer.level })
  if (overlay.viewedFarm.coins < offer.cost) return t('notEnoughCoins')
  return ''
}

const recipeBlockReason = ({
  busy,
  hasFarm,
  locked,
  slotLocked,
  available,
  occupied,
  full,
  recipe,
  t,
}: {
  busy: boolean
  hasFarm: boolean
  locked: boolean
  slotLocked: boolean
  available: boolean
  occupied: boolean
  full: boolean
  recipe: (typeof WORKSHOP_RECIPES)[WorkshopRecipeId]
  t: ReturnType<typeof useFarmLocale>['t']
}): string => {
  if (busy || !hasFarm) return t('actionBusy')
  if (locked || slotLocked) {
    return t('recipeRequirements', { level: recipe.level, workshop: recipe.workshop })
  }
  if (!available) return t('missingIngredients')
  if (occupied) return t('machineOccupied')
  if (full) return t('inventoryFull')
  return ''
}

const FarmWorkshopUpgrade = ({
  overlay,
  stock,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
}) => {
  const { t } = useFarmLocale()
  const offer = WORKSHOP_UPGRADES[stock.workshop]
  const level = getProgress(overlay.viewedFarm, 'workshop').level
  const reason = workshopUpgradeReason(overlay, offer, level, t)
  return (
    <>
      <p>{t('machineCapacity', { n: stock.workshop })}</p>
      {offer ? (
        <>
          <p>{t('workshopLevelCost', { level: offer.level, n: offer.cost })}</p>
          {overlay.own && (
            <button
              type="button"
              className="farm-production-button"
              title={reason || t('hintUpgrade')}
              disabled={
                overlay.snapshot.busy ||
                !overlay.viewedFarm ||
                getProgress(overlay.viewedFarm, 'workshop').level < offer.level ||
                overlay.viewedFarm.coins < offer.cost
              }
              onClick={() => overlay.dispatch({ type: 'upgrade-workshop' })}
            >
              {t('upgradeMachine')}
            </button>
          )}
          {reason && <small>{reason}</small>}
        </>
      ) : (
        <p>{t('maximumTier')}</p>
      )}
    </>
  )
}
const FarmWorkshopRecipe = ({
  overlay,
  stock,
  id,
  slot,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  id: WorkshopRecipeId
  slot: number
}) => {
  const { locale, t } = useFarmLocale()
  const recipe = WORKSHOP_RECIPES[id]
  const name = recipeName(locale, id)
  const locked =
    getProgress(overlay.viewedFarm, 'workshop').level < recipe.level ||
    stock.workshop < recipe.workshop
  const available = recipe.ingredients.every(
    (item) => heldIngredient(overlay.viewedFarm, stock, item) >= item.quantity,
  )
  const output = outputHeld(overlay.viewedFarm, stock, recipe)
  const full = output + recipe.output.quantity > 999
  const machine = stock.machines.find((entry) => entry.slot === slot)
  const occupied = Boolean(machine)
  const reason = recipeBlockReason({
    busy: overlay.snapshot.busy,
    hasFarm: Boolean(overlay.viewedFarm),
    locked,
    slotLocked: slot >= stock.workshop,
    available,
    occupied,
    full,
    recipe,
    t,
  })
  return (
    <article className="farm-recipe-card" aria-label={name}>
      <img className="farm-recipe-output" src={FARM_ASSET_URLS[RECIPE_ASSETS[id]]} alt="" />
      <h4>{name}</h4>
      <p>{farmCountdown(locale, recipe.durationMs)}</p>
      <FarmIngredientList items={recipe.ingredients} farm={overlay.viewedFarm} stock={stock} />
      <p>{t('recipeOutput', { name: recipeOutputName(locale, id), n: recipe.output.quantity })}</p>
      <small>{t('outputCount', { n: output })}</small>
      {locked && (
        <small>{t('recipeRequirements', { level: recipe.level, workshop: recipe.workshop })}</small>
      )}
      {!available && <small>{t('missingIngredients')}</small>}
      {full && <small>{t('inventoryFull')}</small>}
      {overlay.own && (
        <button
          type="button"
          className="farm-production-button"
          title={reason || t('makeRecipe', { name })}
          disabled={Boolean(reason)}
          onClick={() => overlay.dispatch({ type: 'start-machine', slot, recipeId: id })}
        >
          {t('makeRecipe', { name })}
        </button>
      )}
      {occupied && <small>{t('machineOccupied')}</small>}
    </article>
  )
}
const FarmRecipePicker = ({
  overlay,
  stock,
  slot,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  slot: number
}) => {
  const { locale, t } = useFarmLocale()
  const labels = {
    seeds: 'recipeSeeds',
    items: 'recipeItems',
    goods: 'recipeGoods',
    aquatics: 'aquatics',
  } as const
  const [tab, setTab] = useState<keyof typeof labels>('items')
  const [selected, select] = useState<WorkshopRecipeId | null>(null)
  if (selected)
    return (
      <>
        <button
          type="button"
          className="farm-production-button secondary"
          onClick={() => select(null)}
        >
          {t('back')}
        </button>
        <FarmWorkshopRecipe overlay={overlay} stock={stock} slot={slot} id={selected} />
      </>
    )
  return (
    <>
      <div className="farm-tabs" role="group" aria-label={t('chooseRecipe')}>
        {(['seeds', 'items', 'goods', 'aquatics'] as const).map((name) => (
          <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>
            {t(labels[name])}
          </button>
        ))}
      </div>
      {RECIPE_IDS.filter((id) => WORKSHOP_RECIPES[id].tab === tab).map((id) => {
        const recipe = WORKSHOP_RECIPES[id]
        return (
          <button
            key={id}
            type="button"
            className="farm-recipe-choice farm-catalog-row"
            data-recipe={id}
            onClick={() => select(id)}
          >
            <img src={FARM_ASSET_URLS[RECIPE_ASSETS[id]]} alt="" />
            <span>
              <strong>{recipeName(locale, id)}</strong>
              <small>
                {t('recipeRequirements', { level: recipe.level, workshop: recipe.workshop })} ·{' '}
                {farmCountdown(locale, recipe.durationMs)}
              </small>
            </span>
          </button>
        )
      })}
    </>
  )
}
const FarmMachineContext = ({
  overlay,
  stock,
  slot,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  slot: number
}) => {
  const { locale, t } = useFarmLocale()
  const machine = stock.machines.find((entry) => entry.slot === slot)
  if (machine) {
    const recipe = WORKSHOP_RECIPES[machine.recipeId]
    const ready = machine.readyAt <= overlay.now
    const full = outputHeld(overlay.viewedFarm, stock, recipe) + recipe.output.quantity > 999
    return (
      <article className="farm-production-batch">
        <strong>{recipeName(locale, machine.recipeId)}</strong>
        <p role="status">
          {ready
            ? t('batchReady')
            : t('processing', { time: farmCountdown(locale, machine.readyAt - overlay.now) })}
        </p>
        <progress
          aria-label={t('productionProgress')}
          max={1}
          value={Math.max(0, Math.min(1, 1 - (machine.readyAt - overlay.now) / recipe.durationMs))}
        />
        {overlay.own && (
          <button
            type="button"
            className="farm-production-button"
            disabled={overlay.snapshot.busy || !ready || full}
            onClick={() => overlay.dispatch({ type: 'collect-machine', slot })}
          >
            {t('collectProduct')}
          </button>
        )}
        {full && <small>{t('inventoryFull')}</small>}
      </article>
    )
  }
  return slot >= stock.workshop ? (
    <FarmWorkshopUpgrade overlay={overlay} stock={stock} />
  ) : (
    <FarmRecipePicker overlay={overlay} stock={stock} slot={slot} />
  )
}
export {
  FarmWorkshopRecipe,
  FarmRecipePicker,
  FarmMachineContext,
  FarmWorkshopUpgrade,
  FarmIngredientList,
}
