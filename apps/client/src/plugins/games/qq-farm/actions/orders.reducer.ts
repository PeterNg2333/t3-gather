import { ORDER_CONFIG } from '../model/workshop.catalog.ts'
import { orderFor } from '../model/orders.helper.ts'
import { productionFor } from '../model/production.helper.ts'
import { utcDayKey } from '../model/growth.helper.ts'
import { progressDaily } from '../model/daily.helper.ts'
import { ingredientCount, consumeIngredient } from './workshop.reducer.ts'
import { grantXp } from './ledger.helper.ts'
import type { FarmActionContext, FarmActionHandlers } from './types.ts'
const syncOrders = (context: FarmActionContext) => {
  const stock = productionFor(context.self, context.now)
  const day = utcDayKey(context.now)
  if (stock.ordersDayKey !== day) {
    stock.ordersDayKey = day
    stock.orderGenerations = [0, 0, 0]
    stock.ordersCompletedToday = 0
    stock.orderRefreshAt = 0
  }
  return stock
}
const ORDERS_HANDLERS: FarmActionHandlers<'complete-order' | 'refresh-order'> = {
  'complete-order': (context, { slot, dayKey, generation }) => {
    const stock = syncOrders(context)
    if (stock.ordersCompletedToday >= ORDER_CONFIG.dailyCap)
      throw new Error('Daily hot order limit reached.')
    const order = orderFor(context.self, context.now, slot)
    if (order.dayKey !== dayKey || order.generation !== generation)
      throw new Error('This order has changed. Refresh the board.')
    if (order.ingredients.some((item) => ingredientCount(context, item) < item.quantity))
      throw new Error('Not enough ingredients for this order.')
    for (const item of order.ingredients) consumeIngredient(context, item)
    context.self.coins += order.coins
    grantXp(context.self, order.xp, context.now, context.player, 'workshop')
    stock.ordersCompletedToday += 1
    stock.orderGenerations[slot] = Math.max(stock.ordersCompletedToday, order.generation + 1)
    progressDaily(context.self, context.now, 'ordersCompleted')
    return { message: 'Hot order completed.', tone: 'success' }
  },
  'refresh-order': (context, { slot, dayKey, generation }) => {
    const stock = syncOrders(context)
    const previous = orderFor(context.self, context.now, slot)
    if (previous.dayKey !== dayKey || previous.generation !== generation)
      throw new Error('This order has changed. Refresh the board.')
    if (stock.orderRefreshAt > context.now) throw new Error('Wait before refreshing another order.')
    do {
      if (stock.orderGenerations[slot] >= 1_000_000)
        throw new Error('Order generation limit reached.')
      stock.orderGenerations[slot] += 1
    } while (
      JSON.stringify(orderFor(context.self, context.now, slot).ingredients) ===
      JSON.stringify(previous.ingredients)
    )
    stock.orderRefreshAt = context.now + ORDER_CONFIG.refreshMs
    return { message: 'Hot order refreshed.', tone: 'success' }
  },
}
export { ORDERS_HANDLERS }
