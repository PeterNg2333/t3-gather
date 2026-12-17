import { BANK_CONFIG } from '../model/bank.catalog.ts'
import { CROP_CATALOG, CROP_IDS } from '../model/crops.catalog.ts'
import {
  seedExchangeQuotes,
  type ExchangeTrend,
  type SeedExchangeQuote,
} from '../model/bank.helper.ts'
import {
  cropName,
  farmBalance,
  farmText,
  type FarmLocale,
  type FarmTextKey,
} from '../model/locale.helper.ts'
import type {
  BankAsset,
  BankTradeOffer,
  CropId,
  FarmRoomState,
  PlayerFarm,
} from '../model/types.ts'
import type { friendsFor } from './friend-rail.helper.ts'
import type { Uid, User } from '@/kernel/sdk.ts'

const TREND_LABEL_KEYS: Readonly<Record<ExchangeTrend, FarmTextKey>> = {
  sale: 'bankTrendSale',
  hot: 'bankTrendHot',
  normal: 'bankTrendNormal',
}

const TREND_ORDER: Readonly<Record<ExchangeTrend, number>> = {
  sale: 0,
  hot: 1,
  normal: 2,
}

const parsePositiveIntDraft = (draft: string): number | null => {
  const trimmed = draft.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isSafeInteger(value) && value > 0 ? value : null
}

const sortedExchangeQuotes = (
  now: number,
  seeds: Partial<Record<CropId, number>> | undefined,
): SeedExchangeQuote[] =>
  [...seedExchangeQuotes(now)].sort((left, right) => {
    const leftHeld = (seeds?.[left.cropId] ?? 0) > 0 ? 0 : 1
    const rightHeld = (seeds?.[right.cropId] ?? 0) > 0 ? 0 : 1
    if (left.source !== right.source) {
      if (left.source === 'workshop' && leftHeld === 0) return -1
      if (right.source === 'workshop' && rightHeld === 0) return 1
    }
    const trendDiff = TREND_ORDER[left.trend] - TREND_ORDER[right.trend]
    if (trendDiff !== 0) return trendDiff
    if (leftHeld !== rightHeld) return leftHeld - rightHeld
    return CROP_CATALOG[left.cropId].unlockLevel - CROP_CATALOG[right.cropId].unlockLevel
  })

const formatBankAsset = (locale: FarmLocale, asset: BankAsset): string => {
  if (asset.kind === 'coins') {
    return farmText(locale, 'bankCoinsAmount', { n: farmBalance(locale, asset.amount) })
  }
  return farmText(locale, 'bankSeedAmount', {
    n: farmBalance(locale, asset.amount),
    name: cropName(locale, asset.cropId),
  })
}

const initialSeedCropId = (seeds: Partial<Record<CropId, number>> | undefined): CropId => {
  const held = CROP_IDS.find((cropId) => (seeds?.[cropId] ?? 0) > 0)
  return held ?? CROP_IDS[0]
}

interface TeammateBankOffer {
  ownerId: Uid
  ownerName: string
  offer: BankTradeOffer
}

const teammateOffersFrom = (
  roomState: FarmRoomState | null,
  meUid: Uid,
  teammates: readonly User[],
): TeammateBankOffer[] => {
  if (!roomState) return []
  const names = new Map(teammates.map((member) => [member.uid, member.displayName]))
  const items: TeammateBankOffer[] = []
  for (const [ownerId, farm] of Object.entries(roomState.players)) {
    if (ownerId === meUid || !farm.bank?.offers.length) continue
    const ownerName = names.get(ownerId) ?? farm.displayName
    for (const offer of farm.bank.offers) {
      items.push({ ownerId, ownerName, offer })
    }
  }
  return items.sort((left, right) => right.offer.createdAt - left.offer.createdAt)
}

const activeFarmTeammates = (friends: ReturnType<typeof friendsFor>) =>
  friends.filter((friend) => friend.hasFarm === true)

const buildTransferAsset = (
  kind: 'coins' | 'seed',
  cropId: CropId,
  amount: number | null,
): BankAsset | null => {
  if (amount === null) return null
  if (kind === 'coins') return { kind: 'coins', amount }
  return { kind: 'seed', cropId, amount }
}

const canSendBankTransfer = (
  myFarm: Pick<PlayerFarm, 'coins' | 'seeds'>,
  transferredCoins: number,
  recipientUid: string,
  asset: BankAsset | null,
  busy: boolean,
): boolean => {
  if (!recipientUid || !asset || busy) return false
  if (asset.kind === 'coins') {
    return (
      asset.amount >= BANK_CONFIG.minTransferCoins &&
      asset.amount <= BANK_CONFIG.maxTransferCoins &&
      transferredCoins + asset.amount <= BANK_CONFIG.dailyTransferCoinCap &&
      myFarm.coins >= asset.amount
    )
  }
  return (
    asset.amount <= BANK_CONFIG.maxTransferSeeds &&
    (myFarm.seeds[asset.cropId] ?? 0) >= asset.amount
  )
}

export {
  TREND_LABEL_KEYS,
  activeFarmTeammates,
  buildTransferAsset,
  canSendBankTransfer,
  formatBankAsset,
  initialSeedCropId,
  parsePositiveIntDraft,
  sortedExchangeQuotes,
  teammateOffersFrom,
}
export type { TeammateBankOffer }
