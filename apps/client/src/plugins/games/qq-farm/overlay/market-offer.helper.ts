import type { FarmTextKey } from '../model/locale.helper.ts'
import type { CurrencyKind } from '../model/types.ts'

interface MarketCurrencyOffer {
  currency: CurrencyKind
  unitPrice: number
  balance: number
}

const marketPurchaseLimit = (offer: MarketCurrencyOffer | undefined, capacity: number): number =>
  !offer ||
  !Number.isFinite(offer.unitPrice) ||
  !Number.isFinite(offer.balance) ||
  !Number.isFinite(capacity) ||
  offer.unitPrice <= 0
    ? 0
    : Math.max(0, Math.min(99, Math.floor(capacity), Math.floor(offer.balance / offer.unitPrice)))

const validTradeQuantity = (quantity: number, maximum: number): boolean =>
  Number.isSafeInteger(quantity) && quantity > 0 && quantity <= maximum

const tradeIssue = (offer: MarketCurrencyOffer | undefined, limit: number): FarmTextKey => {
  if (offer && offer.balance < offer.unitPrice) return 'notEnoughCoins'
  return limit === 0 ? 'marketStockFull' : 'marketInvalidQuantity'
}

const currencySymbol = (currency: CurrencyKind | undefined): string =>
  currency === 'vouchers' ? '🎟' : '🪙'

export { marketPurchaseLimit, validTradeQuantity, tradeIssue, currencySymbol }
export type { MarketCurrencyOffer }
