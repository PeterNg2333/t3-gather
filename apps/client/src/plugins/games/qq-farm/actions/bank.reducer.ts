import { BANK_CONFIG } from '../model/bank.catalog.ts'
import { bankFor, seedExchangeQuotes, settleBankInterest } from '../model/bank.helper.ts'
import { CROP_CATALOG } from '../model/crops.catalog.ts'
import { addStock } from '../model/production.helper.ts'
import type { BankAsset, CropId, PlayerFarm } from '../model/types.ts'
import { appendLog, spend } from './ledger.helper.ts'
import type { FarmActionHandlers } from './types.ts'

const assertPositiveInt = (value: number, errorMessage: string): void => {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(errorMessage)
}

const assertHasAsset = (farm: PlayerFarm, asset: BankAsset): void => {
  if (asset.kind === 'coins') {
    if (farm.coins < asset.amount) throw new Error('Not enough coins.')
    return
  }
  if ((farm.seeds[asset.cropId] ?? 0) < asset.amount) {
    throw new Error('Not enough seeds in your bag.')
  }
}

const assertCanHold = (farm: PlayerFarm, asset: BankAsset, errorMessage: string): void => {
  if (asset.kind !== 'seed') return
  const current = farm.seeds[asset.cropId] ?? 0
  if (current + asset.amount > BANK_CONFIG.maxSeedStock) throw new Error(errorMessage)
}

const deductAsset = (farm: PlayerFarm, asset: BankAsset): void => {
  if (asset.kind === 'coins') {
    spend(farm, 'coins', asset.amount, 'Not enough coins.')
    return
  }
  const held = farm.seeds[asset.cropId] ?? 0
  if (held < asset.amount) throw new Error('Not enough seeds in your bag.')
  farm.seeds[asset.cropId] = held - asset.amount
}

const creditAsset = (farm: PlayerFarm, asset: BankAsset): void => {
  if (asset.kind === 'coins') {
    farm.coins += asset.amount
    return
  }
  farm.seeds[asset.cropId] = addStock(farm.seeds[asset.cropId] ?? 0, asset.amount)
}

const assetSummary = (asset: BankAsset): string =>
  asset.kind === 'coins'
    ? `${asset.amount} coins`
    : `${asset.amount}x ${CROP_CATALOG[asset.cropId].name} seeds`

const validateOfferAsset = (asset: BankAsset): void => {
  if (asset.kind === 'coins') {
    assertPositiveInt(asset.amount, 'Enter a valid coin amount.')
    if (asset.amount > BANK_CONFIG.maxOfferCoins) {
      throw new Error('Coin offer exceeds the bank limit.')
    }
    return
  }
  assertPositiveInt(asset.amount, 'Choose a valid quantity.')
  if (asset.amount > BANK_CONFIG.maxOfferSeeds) {
    throw new Error('Seed offer exceeds the stack limit.')
  }
  if (!Object.hasOwn(CROP_CATALOG, asset.cropId)) throw new Error('Choose a valid seed.')
}

const assetsMatch = (left: BankAsset, right: BankAsset): boolean => {
  if (left.kind !== right.kind) return false
  if (left.kind === 'coins' && right.kind === 'coins') return true
  return left.kind === 'seed' && right.kind === 'seed' && left.cropId === right.cropId
}

const findQuote = (cropId: CropId, now: number) => {
  const quote = seedExchangeQuotes(now).find((candidate) => candidate.cropId === cropId)
  if (!quote) throw new Error('Choose a valid seed.')
  return quote
}

const validateTransferAsset = (asset: BankAsset, transferredCoins: number): void => {
  if (asset.kind === 'coins') {
    assertPositiveInt(asset.amount, 'Enter a valid coin amount.')
    if (asset.amount < BANK_CONFIG.minTransferCoins) {
      throw new Error('Minimum transfer is 10 coins.')
    }
    if (asset.amount > BANK_CONFIG.maxTransferCoins) {
      throw new Error('Transfer exceeds the per-transfer limit.')
    }
    if (transferredCoins + asset.amount > BANK_CONFIG.dailyTransferCoinCap) {
      throw new Error('Daily coin transfer limit reached.')
    }
    return
  }
  assertPositiveInt(asset.amount, 'Choose a valid quantity.')
  if (asset.amount > BANK_CONFIG.maxTransferSeeds) {
    throw new Error('Seed transfer exceeds the stack limit.')
  }
  if (!Object.hasOwn(CROP_CATALOG, asset.cropId)) throw new Error('Choose a valid seed.')
}

const BANK_HANDLERS: FarmActionHandlers<
  | 'bank-deposit'
  | 'bank-withdraw'
  | 'bank-claim-interest'
  | 'bank-buy-seed'
  | 'bank-sell-seed'
  | 'bank-transfer'
  | 'bank-create-offer'
  | 'bank-cancel-offer'
  | 'bank-accept-offer'
> = {
  'bank-deposit': ({ self, now }, { amount }) => {
    assertPositiveInt(amount, 'Enter a valid coin amount.')
    if (amount < BANK_CONFIG.minDeposit) throw new Error('Minimum deposit is 50 coins.')
    const bank = bankFor(self, now)
    settleBankInterest(bank, now)
    if (bank.vaultCoins + amount > BANK_CONFIG.maxVaultCoins) {
      throw new Error('Bank vault is at capacity.')
    }
    spend(self, 'coins', amount, 'Not enough coins.')
    bank.vaultCoins += amount
    return { message: `Deposited ${amount} coins into the bank.`, tone: 'success' }
  },

  'bank-withdraw': ({ self, now }, { amount }) => {
    assertPositiveInt(amount, 'Enter a valid coin amount.')
    const bank = bankFor(self, now)
    settleBankInterest(bank, now)
    if (bank.vaultCoins < amount) throw new Error('Not enough coins in your bank vault.')
    bank.vaultCoins -= amount
    if (bank.vaultCoins === 0) bank.lastAccruedAt = Math.max(bank.lastAccruedAt, now)
    self.coins += amount
    return { message: `Withdrew ${amount} coins from the bank.`, tone: 'success' }
  },

  'bank-claim-interest': ({ self, now }) => {
    const bank = bankFor(self, now)
    settleBankInterest(bank, now)
    if (bank.accruedInterest <= 0) throw new Error('No bank interest is ready yet.')
    const claimed = bank.accruedInterest
    bank.accruedInterest = 0
    self.coins += claimed
    return { message: `Claimed ${claimed} coins in bank interest.`, tone: 'success' }
  },

  'bank-buy-seed': ({ self, now }, { cropId, quantity }) => {
    assertPositiveInt(quantity, 'Choose a valid quantity.')
    const crop = CROP_CATALOG[cropId]
    if (!crop || crop.source === 'workshop') {
      throw new Error('These seeds are not sold at the seed exchange.')
    }
    if (self.level < crop.unlockLevel) {
      throw new Error(`${crop.name} unlocks at Lv.${crop.unlockLevel}.`)
    }
    const bank = bankFor(self, now)
    if (bank.exchangeBought + quantity > BANK_CONFIG.dailyExchangeBuyCap) {
      throw new Error('Daily seed exchange buy limit reached.')
    }
    const currentStock = self.seeds[cropId] ?? 0
    if (currentStock + quantity > BANK_CONFIG.maxSeedStock) {
      throw new Error('Seed storage is full.')
    }
    const quote = findQuote(cropId, now)
    if (quote.buyPrice === null) {
      throw new Error('These seeds are not sold at the seed exchange.')
    }
    spend(self, 'coins', quote.buyPrice * quantity, 'Not enough coins.')
    bank.exchangeBought += quantity
    self.seeds[cropId] = addStock(currentStock, quantity)
    return { message: `Bought ${quantity}x ${crop.name} seeds.`, tone: 'success' }
  },

  'bank-sell-seed': ({ self, now }, { cropId, quantity }) => {
    assertPositiveInt(quantity, 'Choose a valid quantity.')
    const crop = CROP_CATALOG[cropId]
    if (!crop) throw new Error('Choose a valid seed.')
    const held = self.seeds[cropId] ?? 0
    if (held < quantity) throw new Error('Not enough seeds in your bag.')
    const quote = findQuote(cropId, now)
    const revenue = quote.sellPrice * quantity
    self.seeds[cropId] = held - quantity
    self.coins += revenue
    return {
      message: `Sold ${quantity}x ${crop.name} seeds for ${revenue} coins.`,
      tone: 'success',
    }
  },

  'bank-transfer': ({ state, self, player, now }, { ownerId, asset }) => {
    if (ownerId === self.uid) throw new Error('Cannot transfer to your own farm.')
    const recipient = state.players[ownerId]
    if (!recipient) throw new Error('Teammate farm not found.')
    const bank = bankFor(self, now)
    validateTransferAsset(asset, bank.transferredCoins)
    assertCanHold(recipient, asset, 'Recipient seed storage is full.')
    deductAsset(self, asset)
    if (asset.kind === 'coins') bank.transferredCoins += asset.amount
    creditAsset(recipient, asset)
    appendLog(
      recipient,
      now,
      'bank-transfer',
      player,
      `${player.displayName} sent ${assetSummary(asset)}.`,
    )
    return { message: `Sent ${assetSummary(asset)}.`, tone: 'success' }
  },

  'bank-create-offer': ({ self, now }, { give, want }) => {
    const bank = bankFor(self, now)
    if (bank.offers.length >= BANK_CONFIG.maxOpenOffers) {
      throw new Error('You already have the maximum open offers.')
    }
    validateOfferAsset(give)
    validateOfferAsset(want)
    if (assetsMatch(give, want)) {
      throw new Error('Offer something different from what you ask for.')
    }
    deductAsset(self, give)
    bank.offerSeq += 1
    bank.offers.push({ id: `offer-${bank.offerSeq}`, createdAt: now, give, want })
    return { message: 'Posted a bank trade offer.', tone: 'success' }
  },

  'bank-cancel-offer': ({ self, now }, { offerId }) => {
    const bank = bankFor(self, now)
    const index = bank.offers.findIndex((candidate) => candidate.id === offerId)
    if (index === -1) throw new Error('This trade offer is no longer available.')
    const offer = bank.offers[index]
    assertCanHold(self, offer.give, 'Seed storage is full.')
    bank.offers.splice(index, 1)
    creditAsset(self, offer.give)
    return { message: 'Cancelled trade offer and refunded escrow.', tone: 'success' }
  },

  'bank-accept-offer': ({ state, self, player, now }, { ownerId, offerId }) => {
    if (ownerId === self.uid) throw new Error('Cannot accept your own trade offer.')
    const owner = state.players[ownerId]
    if (!owner) throw new Error('Teammate farm not found.')
    const ownerBank = bankFor(owner, now)
    const index = ownerBank.offers.findIndex((candidate) => candidate.id === offerId)
    if (index === -1) throw new Error('This trade offer is no longer available.')
    const offer = ownerBank.offers[index]
    assertHasAsset(self, offer.want)
    assertCanHold(self, offer.give, 'Seed storage is full.')
    assertCanHold(owner, offer.want, 'Seller seed storage is full.')
    ownerBank.offers.splice(index, 1)
    deductAsset(self, offer.want)
    creditAsset(owner, offer.want)
    creditAsset(self, offer.give)
    appendLog(
      owner,
      now,
      'bank-trade',
      player,
      `${player.displayName} accepted your trade: ${assetSummary(offer.want)} for ${assetSummary(offer.give)}.`,
    )
    return { message: 'Completed bank trade.', tone: 'success' }
  },
}

export { BANK_HANDLERS }
