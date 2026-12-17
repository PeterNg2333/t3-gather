import * as z from 'zod/mini'
import { CROP_IDS } from './crops.catalog.ts'
import { nonNegInt, timestampInt } from './schema-primitives.dto.ts'
import type { BankAsset, BankTradeOffer, FarmBankState } from './types.ts'

const MAX_STORED_VAULT = 10_000_000
const MAX_STORED_OFFER_AMOUNT = 1_000_000
const MAX_STORED_OFFERS = 10
const MAX_STORED_DAILY_COUNT = 100_000
const MAX_OFFER_ID_LENGTH = 48

const positiveOfferAmount = z.int().check(z.gte(1), z.lte(MAX_STORED_OFFER_AMOUNT))

const BankAssetSchema: z.ZodMiniType<BankAsset> = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('coins'),
    amount: positiveOfferAmount,
  }),
  z.object({
    kind: z.literal('seed'),
    cropId: z.enum(CROP_IDS),
    amount: positiveOfferAmount,
  }),
])

const BankTradeOfferSchema: z.ZodMiniType<BankTradeOffer> = z.object({
  id: z.string().check(z.minLength(1), z.maxLength(MAX_OFFER_ID_LENGTH)),
  createdAt: timestampInt,
  give: BankAssetSchema,
  want: BankAssetSchema,
})

const FarmBankSchema: z.ZodMiniType<FarmBankState> = z.object({
  vaultCoins: nonNegInt(MAX_STORED_VAULT),
  accruedInterest: nonNegInt(MAX_STORED_VAULT),
  lastAccruedAt: timestampInt,
  exchangeDayKey: timestampInt,
  exchangeBought: nonNegInt(MAX_STORED_DAILY_COUNT),
  transferDayKey: timestampInt,
  transferredCoins: nonNegInt(MAX_STORED_VAULT),
  offerSeq: timestampInt,
  offers: z.array(BankTradeOfferSchema).check(z.maxLength(MAX_STORED_OFFERS)),
})

export { BankAssetSchema, BankTradeOfferSchema, FarmBankSchema }
