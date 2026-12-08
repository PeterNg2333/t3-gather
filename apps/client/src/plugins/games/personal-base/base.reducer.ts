import { BASE_LIMITS, FURNITURE } from './base.catalog.ts'
import { BaseStateSchema, type BaseAction, type BaseState } from './base.dto.ts'

const createBase = (ownerId: string): BaseState => ({
  ownerId,
  coins: BASE_LIMITS.initialCoins,
  allowanceClaimedAt: 0,
  items: {},
  background: 'meadow',
  backgroundAssetId: null,
  nextId: 0,
  lastAction: { type: 'create', itemId: '' },
})

const baseAllowance = (base: BaseState) => ({
  coins: Math.max(0, Math.min(BASE_LIMITS.allowanceCoins, BASE_LIMITS.allowanceCap - base.coins)),
  readyAt: base.allowanceClaimedAt ? base.allowanceClaimedAt + BASE_LIMITS.allowanceIntervalMs : 0,
})

const changeBase = (
  current: BaseState,
  action: BaseAction,
  playerId: string,
  now = Date.now(),
): BaseState => {
  const base = BaseStateSchema.parse(current)
  if (base.ownerId !== playerId) throw new Error('Only the owner can decorate this base.')
  if (action.type === 'claim-allowance') {
    if (!Number.isSafeInteger(now) || now <= 0)
      throw new Error('Your clock is unavailable. Open your base again.')
    const allowance = baseAllowance(base)
    if (!allowance.coins)
      throw new Error('Daily decorating coins are available below a balance of 1,000.')
    if (now < allowance.readyAt)
      throw new Error('Daily decorating coins can be claimed once every 24 hours.')
    base.coins += allowance.coins
    base.allowanceClaimedAt = now
    base.lastAction = { type: action.type, itemId: '' }
  } else if (action.type === 'buy') {
    const item = FURNITURE[action.kind]
    if (!item) throw new Error('Choose a furniture item from the shop.')
    if (Object.keys(base.items).length >= BASE_LIMITS.maxItems)
      throw new Error('Your room is full. Sell an item first.')
    if (base.coins < item.price)
      throw new Error('Not enough decorating coins. Claim your daily coins or resell furniture.')
    if (base.nextId >= BASE_LIMITS.maxPurchases)
      throw new Error('The purchase limit has been reached.')
    if (action.kind === 'custom' && !action.assetId)
      throw new Error('Choose an uploaded furniture asset first.')
    const itemId = String(base.nextId++)
    base.items[itemId] = {
      kind: action.kind,
      x: 5,
      y: 3,
      rotation: 0,
      assetId: action.kind === 'custom' ? action.assetId! : null,
    }
    base.coins -= item.price
    base.lastAction = { type: action.type, itemId }
  } else if (action.type === 'background') {
    base.background = action.background
    base.backgroundAssetId = action.assetId ?? null
    base.lastAction = { type: action.type, itemId: '' }
  } else {
    const item = base.items[action.itemId]
    if (!item) throw new Error('This item is no longer in your room.')
    if (action.type === 'sell') {
      base.coins += Math.floor(FURNITURE[item.kind].price / 2)
      delete base.items[action.itemId]
    } else {
      base.items[action.itemId] = { ...item, x: action.x, y: action.y, rotation: action.rotation }
    }
    base.lastAction = { type: action.type, itemId: action.itemId }
  }
  return BaseStateSchema.parse(base)
}

export { createBase, changeBase, baseAllowance }
