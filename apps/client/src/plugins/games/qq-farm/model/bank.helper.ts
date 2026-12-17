import { BANK_CONFIG } from './bank.catalog.ts'
import { CROP_CATALOG, CROP_IDS } from './crops.catalog.ts'
import { hashString, utcDayKey } from './growth.helper.ts'
import type { CropId, FarmBankState, PlayerFarm } from './types.ts'

type ExchangeTrend = 'sale' | 'hot' | 'normal'

interface BankInterestSnapshot {
  accruedInterest: number
  lastAccruedAt: number
  hourlyInterest: number
  nextInterestInMs: number | null
  atCap: boolean
}

interface SeedExchangeQuote {
  cropId: CropId
  trend: ExchangeTrend
  buyPrice: number | null
  sellPrice: number
  source: 'shop' | 'workshop'
}

const SHOP_TREND_RANGES = {
  sale: {
    buyMin: BANK_CONFIG.saleBuyMinPct,
    buySpan: BANK_CONFIG.saleBuySpanPct,
    sellMin: BANK_CONFIG.saleSellMinPct,
    sellSpan: BANK_CONFIG.saleSellSpanPct,
  },
  normal: {
    buyMin: BANK_CONFIG.normalBuyMinPct,
    buySpan: BANK_CONFIG.normalBuySpanPct,
    sellMin: BANK_CONFIG.normalSellMinPct,
    sellSpan: BANK_CONFIG.normalSellSpanPct,
  },
  hot: {
    buyMin: BANK_CONFIG.hotBuyMinPct,
    buySpan: BANK_CONFIG.hotBuySpanPct,
    sellMin: BANK_CONFIG.hotSellMinPct,
    sellSpan: BANK_CONFIG.hotSellSpanPct,
  },
} as const

const createEmptyBank = (now: number): FarmBankState => {
  const dayKey = utcDayKey(now)
  return {
    vaultCoins: 0,
    accruedInterest: 0,
    lastAccruedAt: Math.max(0, now),
    exchangeDayKey: dayKey,
    exchangeBought: 0,
    transferDayKey: dayKey,
    transferredCoins: 0,
    offerSeq: 0,
    offers: [],
  }
}

const readBank = (farm: Pick<PlayerFarm, 'bank'>, now: number): FarmBankState => {
  if (!farm.bank) return createEmptyBank(now)
  const dayKey = utcDayKey(now)
  return {
    ...farm.bank,
    exchangeDayKey: dayKey,
    exchangeBought: farm.bank.exchangeDayKey === dayKey ? farm.bank.exchangeBought : 0,
    transferDayKey: dayKey,
    transferredCoins: farm.bank.transferDayKey === dayKey ? farm.bank.transferredCoins : 0,
    offers: farm.bank.offers,
  }
}

const bankFor = (farm: PlayerFarm, now: number): FarmBankState => {
  const dayKey = utcDayKey(now)
  if (!farm.bank) {
    farm.bank = createEmptyBank(now)
    return farm.bank
  }
  if (farm.bank.exchangeDayKey !== dayKey) {
    farm.bank.exchangeDayKey = dayKey
    farm.bank.exchangeBought = 0
  }
  if (farm.bank.transferDayKey !== dayKey) {
    farm.bank.transferDayKey = dayKey
    farm.bank.transferredCoins = 0
  }
  return farm.bank
}

const hourlyBankInterest = (vaultCoins: number): number =>
  Math.floor(
    (Math.max(0, vaultCoins) * BANK_CONFIG.interestBpsPerHour) / BANK_CONFIG.bpsDenominator,
  )

const projectBankInterest = (
  bank: Pick<FarmBankState, 'vaultCoins' | 'accruedInterest' | 'lastAccruedAt'>,
  now: number,
): BankInterestSnapshot => {
  const safeNow = Math.max(bank.lastAccruedAt, now)
  const hourlyInterest = hourlyBankInterest(bank.vaultCoins)
  const alreadyAtCap = bank.accruedInterest >= BANK_CONFIG.maxAccruedInterest
  if (bank.vaultCoins <= 0 || hourlyInterest <= 0 || alreadyAtCap) {
    return {
      accruedInterest: Math.min(BANK_CONFIG.maxAccruedInterest, bank.accruedInterest),
      lastAccruedAt: safeNow,
      hourlyInterest,
      nextInterestInMs: null,
      atCap: alreadyAtCap,
    }
  }
  const rawElapsed = Math.max(0, safeNow - bank.lastAccruedAt)
  const cappedElapsed = Math.min(rawElapsed, BANK_CONFIG.maxAccrualMs)
  const wholeHours = Math.floor(cappedElapsed / BANK_CONFIG.interestIntervalMs)
  const nextAccrued = Math.min(
    BANK_CONFIG.maxAccruedInterest,
    bank.accruedInterest + wholeHours * hourlyInterest,
  )
  const atCap = nextAccrued >= BANK_CONFIG.maxAccruedInterest
  const pauseWindow = rawElapsed >= BANK_CONFIG.maxAccrualMs || atCap
  const nextLastAccruedAt = pauseWindow
    ? safeNow
    : bank.lastAccruedAt + wholeHours * BANK_CONFIG.interestIntervalMs
  const elapsedIntoHour = safeNow - nextLastAccruedAt
  const nextInterestInMs = pauseWindow ? null : BANK_CONFIG.interestIntervalMs - elapsedIntoHour
  return {
    accruedInterest: nextAccrued,
    lastAccruedAt: nextLastAccruedAt,
    hourlyInterest,
    nextInterestInMs,
    atCap,
  }
}

const settleBankInterest = (bank: FarmBankState, now: number): number => {
  const snapshot = projectBankInterest(bank, now)
  const gained = Math.max(0, snapshot.accruedInterest - bank.accruedInterest)
  bank.accruedInterest = snapshot.accruedInterest
  bank.lastAccruedAt = snapshot.lastAccruedAt
  return gained
}

const exchangeWindowIndex = (now: number): number =>
  Math.floor(Math.max(0, now) / BANK_CONFIG.exchangeWindowMs)

const nextExchangeResetMs = (now: number): number => {
  const safeNow = Math.max(0, now)
  return (exchangeWindowIndex(safeNow) + 1) * BANK_CONFIG.exchangeWindowMs - safeNow
}

const quoteShopCrop = (
  cropId: CropId,
  windowIndex: number,
  trend: ExchangeTrend,
): SeedExchangeQuote => {
  const crop = CROP_CATALOG[cropId]
  const range = SHOP_TREND_RANGES[trend]
  const buyHash = hashString(`bank-buy:${windowIndex}:${cropId}`)
  const sellHash = hashString(`bank-sell:${windowIndex}:${cropId}`)
  const buyPct = range.buyMin + (buyHash % range.buySpan)
  const sellPct = range.sellMin + (sellHash % range.sellSpan)
  const buyPrice = Math.max(2, Math.round((crop.seedCost * buyPct) / 100))
  const rawSell = Math.max(1, Math.round((crop.seedCost * sellPct) / 100))
  const sellPrice = Math.max(1, Math.min(rawSell, buyPrice - 1, Math.max(1, crop.seedCost - 1)))
  return {
    cropId,
    trend,
    buyPrice,
    sellPrice,
    source: 'shop',
  }
}

const quoteWorkshopCrop = (cropId: CropId, windowIndex: number): SeedExchangeQuote => {
  const crop = CROP_CATALOG[cropId]
  const workshopHash = hashString(`bank-workshop:${windowIndex}:${cropId}`)
  const sellPct = BANK_CONFIG.workshopSellMinPct + (workshopHash % BANK_CONFIG.workshopSellSpanPct)
  const baseValue = Math.max(10, Math.round(crop.sellPrice * BANK_CONFIG.workshopSeedBaseFactor))
  const sellPrice = Math.max(1, Math.round((baseValue * sellPct) / 100))
  const trend: ExchangeTrend = workshopHash % 3 === 0 ? 'hot' : 'normal'
  return {
    cropId,
    trend,
    buyPrice: null,
    sellPrice,
    source: 'workshop',
  }
}

const trendForShopCrop = (
  cropId: CropId,
  saleIds: ReadonlySet<CropId>,
  hotIds: ReadonlySet<CropId>,
): ExchangeTrend => {
  if (saleIds.has(cropId)) return 'sale'
  if (hotIds.has(cropId)) return 'hot'
  return 'normal'
}

const seedExchangeQuotes = (now: number): SeedExchangeQuote[] => {
  const windowIndex = exchangeWindowIndex(now)
  const rankedShop = CROP_IDS.filter((id) => CROP_CATALOG[id].source === 'shop')
    .map((id) => ({ id, rank: hashString(`bank-rank:${windowIndex}:${id}`) }))
    .sort((left, right) => left.rank - right.rank || left.id.localeCompare(right.id))
  const saleIds = new Set(rankedShop.slice(0, BANK_CONFIG.minFeaturedSaleCount).map((e) => e.id))
  const hotIds = new Set(rankedShop.slice(-BANK_CONFIG.minFeaturedHotCount).map((e) => e.id))
  return CROP_IDS.map((cropId) => {
    if (CROP_CATALOG[cropId].source === 'workshop') return quoteWorkshopCrop(cropId, windowIndex)
    return quoteShopCrop(cropId, windowIndex, trendForShopCrop(cropId, saleIds, hotIds))
  })
}

export {
  bankFor,
  createEmptyBank,
  exchangeWindowIndex,
  hourlyBankInterest,
  nextExchangeResetMs,
  projectBankInterest,
  readBank,
  seedExchangeQuotes,
  settleBankInterest,
}
export type { BankInterestSnapshot, ExchangeTrend, SeedExchangeQuote }
