import { ordersFor } from '../model/orders.helper.ts'
import { utcDayKey } from '../model/growth.helper.ts'
import { heldIngredient } from '../model/production-view.helper.ts'
import { ORDER_CONFIG } from '../model/workshop.catalog.ts'
import { farmCountdown } from '../model/locale.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import { FarmIngredientList } from './FarmWorkshopRecipe.tsx'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const FarmOrdersPanel = ({
  overlay,
  stock,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
}) => {
  const { locale, t } = useFarmLocale()
  const farm = overlay.viewedFarm
  if (!farm) return <p>{t('loading')}</p>
  const today = stock.ordersDayKey === utcDayKey(overlay.now)
  const completed = today ? stock.ordersCompletedToday : 0
  const wait = today ? Math.max(0, stock.orderRefreshAt - overlay.now) : 0
  return (
    <>
      <p>{t('ordersToday', { n: completed })}</p>
      {completed >= ORDER_CONFIG.dailyCap && <p>{t('ordersLimit')}</p>}
      {ordersFor(farm, overlay.now).map((order) => {
        const available = order.ingredients.every(
          (item) => heldIngredient(farm, stock, item) >= item.quantity,
        )
        const identity = { slot: order.slot, dayKey: order.dayKey, generation: order.generation }
        return (
          <article
            key={`${order.dayKey}-${order.slot}-${order.generation}`}
            className="farm-order"
            aria-label={t('orderNumber', { n: order.slot + 1 })}
          >
            <strong>{t('orderNumber', { n: order.slot + 1 })}</strong>
            <FarmIngredientList farm={farm} stock={stock} items={order.ingredients} />
            <p>{t('orderReward', { coins: order.coins, xp: order.xp })}</p>
            {overlay.own && (
              <div className="farm-production-actions-row">
                <button
                  type="button"
                  className="farm-production-button"
                  disabled={
                    overlay.snapshot.busy || !available || completed >= ORDER_CONFIG.dailyCap
                  }
                  onClick={() => overlay.dispatch({ type: 'complete-order', ...identity })}
                >
                  {t('completeOrder')}
                </button>
                <button
                  type="button"
                  className="farm-production-button secondary"
                  disabled={overlay.snapshot.busy || wait > 0}
                  onClick={() => overlay.dispatch({ type: 'refresh-order', ...identity })}
                >
                  {t('refreshOrder')}
                </button>
              </div>
            )}
          </article>
        )
      })}
      {wait > 0 && <small>{t('refreshWait', { time: farmCountdown(locale, wait) })}</small>}
    </>
  )
}
export { FarmOrdersPanel }
