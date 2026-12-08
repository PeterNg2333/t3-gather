import { useState } from 'react'
import workshopUrl from '@/plugins/games/qq-farm/assets/workshop-scene.webp?url'
import {
  cropName,
  farmCountdown,
  farmItemName,
} from '@/plugins/games/qq-farm/model/locale.helper.ts'
import {
  RECIPES,
  WORKSHOPS,
  productionOf,
} from '@/plugins/games/qq-farm/model/production.catalog.ts'
import type { CropId, ProductId } from '@/plugins/games/qq-farm/model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { FarmProductionContext } from './FarmProductionContext.tsx'
import { useFarmLocale } from './locale.context.ts'

const FarmWorkshopRecipe = ({ overlay, id }: { overlay: FarmOverlayModel; id: ProductId }) => {
  const { viewedFarm, own, now, snapshot, dispatch } = overlay
  const { locale, t } = useFarmLocale()
  const stock = productionOf(viewedFarm)
  const level = viewedFarm?.level ?? 1
  const upgrade = WORKSHOPS[stock.workshop]
  const recipe = RECIPES[id]
  const name = farmItemName(locale, id)
  const job = stock.job
  const ready = job && job.readyAt <= now
  const ingredients = [
    ...(recipe.milk ? [{ name: t('milk'), held: stock.milk, needed: recipe.milk }] : []),
    ...Object.entries(recipe.crops).map(([crop, amount]) => ({
      name: cropName(locale, crop as CropId),
      held: viewedFarm?.barn[crop as CropId] ?? 0,
      needed: amount,
    })),
  ]
  const available = ingredients.every((ingredient) => ingredient.held >= ingredient.needed)
  const locked = level < recipe.level || stock.workshop < recipe.workshop
  return (
    <article className="farm-recipe-card" aria-label={name}>
      {own && upgrade && stock.workshop < recipe.workshop && (
        <div className="farm-workshop-upgrade">
          <button
            type="button"
            className="farm-production-button secondary"
            disabled={
              snapshot.busy || level < upgrade.level || (viewedFarm?.coins ?? 0) < upgrade.cost
            }
            onClick={() => dispatch({ type: 'upgrade-workshop' })}
            aria-label={t(stock.workshop === 0 ? 'buildWorkshop' : 'upgradeWorkshop')}
          >
            {t('coinAction', {
              action: t(stock.workshop === 0 ? 'buildWorkshop' : 'upgradeWorkshop'),
              n: upgrade.cost,
            })}
          </button>
          <small>{t('requiresLevel', { n: upgrade.level })}</small>
        </div>
      )}
      {job?.recipeId !== id && (
        <p>
          {farmCountdown(locale, recipe.durationMs)} · {t('valueMultiplier')}
        </p>
      )}
      {job?.recipeId !== id && (
        <ul aria-label={t('recipeIngredients', { name })}>
          {ingredients.map((ingredient) => (
            <li key={ingredient.name} data-enough={ingredient.held >= ingredient.needed}>
              <span>{ingredient.name}</span>
              <b>
                {ingredient.held}/{ingredient.needed}
              </b>
            </li>
          ))}
        </ul>
      )}
      {(locked || !available || (job && job.recipeId !== id)) && job?.recipeId !== id && (
        <p className="farm-recipe-hint">
          {locked
            ? t('recipeRequirements', { level: recipe.level, workshop: recipe.workshop })
            : !available
              ? t('missingIngredients')
              : job
                ? t('waitBatch')
                : t('readyToMake')}
        </p>
      )}
      {own && !job && (
        <button
          type="button"
          className="farm-production-button"
          disabled={snapshot.busy || locked || Boolean(job) || !available}
          onClick={() => dispatch({ type: 'start-processing', recipeId: id })}
        >
          {t('makeProduct', { name })}
        </button>
      )}
      {job?.recipeId === id && (
        <div className="farm-production-batch" aria-label={t('currentProductionBatch')}>
          <p role="status">
            {ready
              ? t('batchReady')
              : t('processing', { time: farmCountdown(locale, job.readyAt - now) })}
          </p>
          <progress
            aria-label={t('productionProgress')}
            max={1}
            value={Math.max(0, Math.min(1, 1 - (job.readyAt - now) / recipe.durationMs))}
          />
          {own && (
            <button
              className="farm-production-button"
              type="button"
              disabled={snapshot.busy || !ready}
              onClick={() => dispatch({ type: 'collect-product' })}
            >
              {t('collectProduct')}
            </button>
          )}
        </div>
      )}
      <div className="farm-finished-goods">
        <strong>{t('productStock', { n: stock.products[id] })}</strong>
        {own && stock.products[id] > 0 && (
          <button
            type="button"
            className="farm-production-button secondary"
            disabled={snapshot.busy || stock.products[id] === 0}
            onClick={() => dispatch({ type: 'sell-product', productId: id })}
            aria-label={t('sellProduct', { name })}
          >
            {t('sellEachValue', { n: recipe.sellPrice })}
          </button>
        )}
      </div>
    </article>
  )
}

const STATIONS: { id: ProductId; x: number; y: number }[] = [
  { id: 'cream', x: 380, y: 585 },
  { id: 'jam', x: 655, y: 440 },
  { id: 'bouquet', x: 975, y: 570 },
]

const FarmWorkshopView = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { locale, t } = useFarmLocale()
  const [selected, select] = useState<ProductId | null>(null)
  const stock = productionOf(overlay.viewedFarm)
  const point = STATIONS.find(({ id }) => id === selected)
  return (
    <div
      className="farm-production-world"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) select(null)
      }}
    >
      <img className="farm-production-background" src={workshopUrl} alt="" />
      {STATIONS.map(({ id, x, y }) => {
        const job = stock.job?.recipeId === id ? stock.job : null
        return (
          <button
            key={id}
            type="button"
            className="farm-world-object farm-world-station"
            style={{ left: x, top: y }}
            aria-label={farmItemName(locale, id)}
            data-working={Boolean(job && job.readyAt > overlay.now)}
            onClick={() => select(id)}
          >
            {job && (
              <span className="farm-animal-bubble" role="status">
                {job.readyAt <= overlay.now
                  ? t('batchReady')
                  : t('processing', { time: farmCountdown(locale, job.readyAt - overlay.now) })}
              </span>
            )}
            <strong>{farmItemName(locale, id)}</strong>
          </button>
        )
      })}
      {selected && point && (
        <FarmProductionContext
          key={selected}
          overlay={overlay}
          title={farmItemName(locale, selected)}
          point={point}
          onClose={() => select(null)}
        >
          <FarmWorkshopRecipe overlay={overlay} id={selected} />
        </FarmProductionContext>
      )}
    </div>
  )
}

export { FarmWorkshopView }
