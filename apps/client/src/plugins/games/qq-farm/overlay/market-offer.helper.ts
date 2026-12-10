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

export { marketPurchaseLimit, validTradeQuantity }
export type { MarketCurrencyOffer }
