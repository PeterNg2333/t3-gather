import { createElement } from 'react'
import { describe, expect, test } from 'vitest'
import { toPartKey, type RoomView } from '@/kernel/sdk.ts'
import { applyFarmTransition, changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { BANK_CONFIG } from '@/plugins/games/qq-farm/model/bank.catalog.ts'
import {
  projectBankInterest,
  readBank,
  seedExchangeQuotes,
} from '@/plugins/games/qq-farm/model/bank.helper.ts'
import { CROP_CATALOG, CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { localizeFarmMessage } from '@/plugins/games/qq-farm/model/feedback.helper.ts'
import { farmActivityText } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import { partitionFarmTransition } from '@/plugins/games/qq-farm/model/partition-transition.helper.ts'
import { PlayerFarmSchema } from '@/plugins/games/qq-farm/model/state.dto.ts'
import {
  FarmPartSchema,
  type FarmBoard,
  type FarmPart,
} from '@/plugins/games/qq-farm/model/sync.dto.ts'
import { farmBoardFromLegacy, splitFarmPart } from '@/plugins/games/qq-farm/model/sync.helper.ts'
import { FARM_TOKEN_IDS } from '@/plugins/games/qq-farm/model/tokens.catalog.ts'
import type { FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'
import { FarmBankModal } from '@/plugins/games/qq-farm/overlay/FarmBankModal.tsx'
import { FarmBuildings } from '@/plugins/games/qq-farm/overlay/FarmBuildings.tsx'
import { overlayFor, renderFarm, stockedRoom } from './farm-ui.fixture.ts'
import { alice, BASE_TIME, bob, carol, seedRoomWithPlayers } from './farm.fixture.ts'

const HOUR = 3_600_000
const DAY = 24 * HOUR

const viewOf = (state: FarmRoomState): RoomView<FarmBoard, FarmPart> => ({
  board: farmBoardFromLegacy(state),
  part: (key) => (state.players[key] ? splitFarmPart(state.players[key]).state : null),
  balance: (uid, tokenId) =>
    state.players[uid]?.[tokenId === FARM_TOKEN_IDS.coins ? 'coins' : 'vouchers'] ?? null,
})

describe('Farm Bank: savings, interest, and validation', () => {
  test('deposits, accrues 1%/hour capped at 48h, preserves sub-hour remainder, and resets on zero vault', () => {
    let state = seedRoomWithPlayers(alice)
    state.players.alice.coins = 5_000

    state = changeFarm(
      state,
      { type: 'bank-deposit', amount: 1_000 },
      { player: alice, now: BASE_TIME },
    )
    expect(state.players.alice.coins).toBe(4_000)
    expect(state.players.alice.bank?.vaultCoins).toBe(1_000)
    expect(
      projectBankInterest(
        readBank(state.players.alice, BASE_TIME + 1_800_000),
        BASE_TIME + 1_800_000,
      ),
    ).toMatchObject({
      accruedInterest: 0,
      hourlyInterest: 10,
    })

    state = changeFarm(
      state,
      { type: 'bank-withdraw', amount: 500 },
      { player: alice, now: BASE_TIME + 90 * 60_000 },
    )
    expect(state.players.alice.coins).toBe(4_500)
    expect(state.players.alice.bank?.vaultCoins).toBe(500)
    expect(state.players.alice.bank?.accruedInterest).toBe(10)
    expect(state.players.alice.bank?.lastAccruedAt).toBe(BASE_TIME + HOUR)

    const nextHourSnapshot = projectBankInterest(
      readBank(state.players.alice, BASE_TIME + 2 * HOUR),
      BASE_TIME + 2 * HOUR,
    )
    expect(nextHourSnapshot.accruedInterest).toBe(15)

    state = changeFarm(
      state,
      { type: 'bank-claim-interest' },
      { player: alice, now: BASE_TIME + 2 * HOUR },
    )
    expect(state.players.alice.coins).toBe(4_515)
    expect(state.players.alice.bank?.accruedInterest).toBe(0)

    state = changeFarm(
      state,
      { type: 'bank-withdraw', amount: 500 },
      { player: alice, now: BASE_TIME + 2 * HOUR },
    )
    expect(state.players.alice.bank?.vaultCoins).toBe(0)

    state = changeFarm(
      state,
      { type: 'bank-deposit', amount: 1_000 },
      { player: alice, now: BASE_TIME + 10 * HOUR },
    )
    expect(state.players.alice.bank?.accruedInterest).toBe(0)

    const after72h = projectBankInterest(
      readBank(state.players.alice, BASE_TIME + 82 * HOUR),
      BASE_TIME + 82 * HOUR,
    )
    expect(after72h.accruedInterest).toBe(480)
  })

  test('enforces savings bounds and interest caps', () => {
    const state = seedRoomWithPlayers(alice)
    state.players.alice.coins = BANK_CONFIG.maxVaultCoins + 100
    expect(() =>
      changeFarm(state, { type: 'bank-deposit', amount: 49 }, { player: alice, now: BASE_TIME }),
    ).toThrow('Minimum deposit is 50 coins.')
    expect(() =>
      changeFarm(state, { type: 'bank-deposit', amount: 50.5 }, { player: alice, now: BASE_TIME }),
    ).toThrow('Enter a valid coin amount.')
    expect(() =>
      changeFarm(
        state,
        { type: 'bank-deposit', amount: BANK_CONFIG.maxVaultCoins + 1 },
        { player: alice, now: BASE_TIME },
      ),
    ).toThrow('Bank vault is at capacity.')
    expect(() =>
      changeFarm(state, { type: 'bank-withdraw', amount: 50 }, { player: alice, now: BASE_TIME }),
    ).toThrow('Not enough coins in your bank vault.')
    expect(() =>
      changeFarm(state, { type: 'bank-claim-interest' }, { player: alice, now: BASE_TIME }),
    ).toThrow('No bank interest is ready yet.')
  })
})

describe('Farm Bank: seed exchange quotes and bounds', () => {
  test('is deterministic per 4h window and arbitrage-free across 200 windows', () => {
    expect(seedExchangeQuotes(BASE_TIME)).toEqual(seedExchangeQuotes(BASE_TIME))
    expect(seedExchangeQuotes(BASE_TIME)).toEqual(seedExchangeQuotes(BASE_TIME + 60_000))

    for (let window = 0; window < 200; window += 1) {
      const now = window * BANK_CONFIG.exchangeWindowMs
      const quotes = seedExchangeQuotes(now)
      expect(quotes).toHaveLength(CROP_IDS.length)
      const shopQuotes = quotes.filter((quote) => quote.source === 'shop')
      expect(shopQuotes.filter((q) => q.trend === 'sale').length).toBeGreaterThanOrEqual(
        BANK_CONFIG.minFeaturedSaleCount,
      )
      expect(shopQuotes.filter((q) => q.trend === 'hot').length).toBeGreaterThanOrEqual(
        BANK_CONFIG.minFeaturedHotCount,
      )
      for (const quote of shopQuotes) {
        expect(quote.buyPrice).not.toBeNull()
        expect(quote.buyPrice!).toBeGreaterThanOrEqual(2)
        expect(quote.sellPrice).toBeGreaterThanOrEqual(1)
        expect(quote.sellPrice).toBeLessThan(quote.buyPrice!)
        expect(quote.sellPrice).toBeLessThan(CROP_CATALOG[quote.cropId].seedCost)
      }
      for (const quote of quotes.filter((q) => q.source === 'workshop')) {
        expect(quote.buyPrice).toBeNull()
        expect(quote.sellPrice).toBeGreaterThan(0)
      }
    }
  })

  test('buys shop seeds with daily cap and cashes out workshop seeds', () => {
    let state = seedRoomWithPlayers(alice)
    state.players.alice.coins = 50_000
    state.players.alice.level = 55
    state.players.alice.seeds['crystal-berry'] = 4

    const quotes = seedExchangeQuotes(BASE_TIME)
    const radishQuote = quotes.find((q) => q.cropId === 'radish')!
    const crystalQuote = quotes.find((q) => q.cropId === 'crystal-berry')!

    const startCoins = state.players.alice.coins
    const beforeRadish = state.players.alice.seeds.radish
    state = changeFarm(
      state,
      { type: 'bank-buy-seed', cropId: 'radish', quantity: 10 },
      { player: alice, now: BASE_TIME },
    )
    expect(state.players.alice.seeds.radish).toBe(beforeRadish + 10)
    expect(state.players.alice.coins).toBe(startCoins - radishQuote.buyPrice! * 10)
    expect(state.players.alice.bank?.exchangeBought).toBe(10)

    state = changeFarm(
      state,
      { type: 'bank-sell-seed', cropId: 'crystal-berry', quantity: 4 },
      { player: alice, now: BASE_TIME },
    )
    expect(state.players.alice.seeds['crystal-berry']).toBe(0)
    expect(state.players.alice.coins).toBe(
      startCoins - radishQuote.buyPrice! * 10 + crystalQuote.sellPrice * 4,
    )

    expect(() =>
      changeFarm(
        state,
        { type: 'bank-buy-seed', cropId: 'crystal-berry', quantity: 1 },
        { player: alice, now: BASE_TIME },
      ),
    ).toThrow('These seeds are not sold at the seed exchange.')

    expect(() =>
      changeFarm(
        state,
        { type: 'bank-buy-seed', cropId: 'radish', quantity: 91 },
        { player: alice, now: BASE_TIME },
      ),
    ).toThrow('Daily seed exchange buy limit reached.')

    state = changeFarm(
      state,
      { type: 'bank-buy-seed', cropId: 'radish', quantity: 10 },
      { player: alice, now: BASE_TIME + DAY },
    )
    expect(state.players.alice.bank?.exchangeBought).toBe(10)

    state.players.alice.level = 1
    expect(() =>
      changeFarm(
        state,
        { type: 'bank-buy-seed', cropId: 'rose', quantity: 1 },
        { player: alice, now: BASE_TIME + DAY },
      ),
    ).toThrow(/unlocks at Lv\./)

    state.players.alice.level = 55
    state.players.alice.seeds.radish = 995
    expect(() =>
      changeFarm(
        state,
        { type: 'bank-buy-seed', cropId: 'radish', quantity: 5 },
        { player: alice, now: BASE_TIME + DAY },
      ),
    ).toThrow('Seed storage is full.')
  })
})

describe('Farm Bank: teammate transfers, escrow offers, sync & UI', () => {
  test('supports coin and seed transfers with daily limit and rollback safety', () => {
    let state = seedRoomWithPlayers(alice, bob)
    state.players.alice.coins = 300_000
    state.players.alice.seeds.carrot = 12
    const bobInitialCoins = state.players.bob.coins

    state = changeFarm(
      state,
      { type: 'bank-transfer', ownerId: bob.uid, asset: { kind: 'coins', amount: 125_000 } },
      { player: alice, now: BASE_TIME },
    )
    expect(state.players.alice.coins).toBe(175_000)
    expect(state.players.bob.coins).toBe(bobInitialCoins + 125_000)
    expect(state.players.bob.log[0]?.kind).toBe('bank-transfer')

    state = changeFarm(
      state,
      {
        type: 'bank-transfer',
        ownerId: bob.uid,
        asset: { kind: 'seed', cropId: 'carrot', amount: 5 },
      },
      { player: alice, now: BASE_TIME },
    )
    expect(state.players.alice.seeds.carrot).toBe(7)
    expect(state.players.bob.seeds.carrot).toBe(5)

    expect(() =>
      changeFarm(
        state,
        { type: 'bank-transfer', ownerId: alice.uid, asset: { kind: 'coins', amount: 50 } },
        { player: alice, now: BASE_TIME },
      ),
    ).toThrow('Cannot transfer to your own farm.')

    expect(() =>
      changeFarm(
        state,
        { type: 'bank-transfer', ownerId: bob.uid, asset: { kind: 'coins', amount: 125_001 } },
        { player: alice, now: BASE_TIME },
      ),
    ).toThrow('Daily coin transfer limit reached.')

    state.players.bob.seeds.carrot = 998
    expect(() =>
      changeFarm(
        state,
        {
          type: 'bank-transfer',
          ownerId: bob.uid,
          asset: { kind: 'seed', cropId: 'carrot', amount: 3 },
        },
        { player: alice, now: BASE_TIME },
      ),
    ).toThrow('Recipient seed storage is full.')
    expect(state.players.alice.seeds.carrot).toBe(7)
  })

  test('escrows, cancels, and swaps offers atomically between teammates', () => {
    let state = seedRoomWithPlayers(alice, bob, carol)
    state.players.alice.coins = 2_000
    state.players.alice.seeds.carrot = 20
    state.players.bob.coins = 1_500

    state = changeFarm(
      state,
      {
        type: 'bank-create-offer',
        give: { kind: 'seed', cropId: 'carrot', amount: 10 },
        want: { kind: 'coins', amount: 300 },
      },
      { player: alice, now: BASE_TIME },
    )
    expect(state.players.alice.seeds.carrot).toBe(10)
    const offerId = state.players.alice.bank!.offers[0]!.id

    expect(() =>
      changeFarm(
        state,
        {
          type: 'bank-create-offer',
          give: { kind: 'coins', amount: 10 },
          want: { kind: 'coins', amount: 20 },
        },
        { player: alice, now: BASE_TIME },
      ),
    ).toThrow('Offer something different from what you ask for.')

    expect(() =>
      changeFarm(
        state,
        { type: 'bank-accept-offer', ownerId: alice.uid, offerId },
        { player: alice, now: BASE_TIME },
      ),
    ).toThrow('Cannot accept your own trade offer.')

    state = changeFarm(
      state,
      { type: 'bank-accept-offer', ownerId: alice.uid, offerId },
      { player: bob, now: BASE_TIME + 1_000 },
    )
    expect(state.players.alice.bank?.offers).toHaveLength(0)
    expect(state.players.alice.coins).toBe(2_300)
    expect(state.players.bob.coins).toBe(1_200)
    expect(state.players.bob.seeds.carrot).toBe(10)
    expect(state.players.alice.log[0]?.kind).toBe('bank-trade')

    expect(() =>
      changeFarm(
        state,
        { type: 'bank-accept-offer', ownerId: alice.uid, offerId },
        { player: carol, now: BASE_TIME + 2_000 },
      ),
    ).toThrow('This trade offer is no longer available.')

    state = changeFarm(
      state,
      {
        type: 'bank-create-offer',
        give: { kind: 'coins', amount: 400 },
        want: { kind: 'seed', cropId: 'radish', amount: 5 },
      },
      { player: alice, now: BASE_TIME + 3_000 },
    )
    const cancelId = state.players.alice.bank!.offers[0]!.id
    expect(state.players.alice.coins).toBe(1_900)
    state = changeFarm(
      state,
      { type: 'bank-cancel-offer', offerId: cancelId },
      { player: alice, now: BASE_TIME + 4_000 },
    )
    expect(state.players.alice.coins).toBe(2_300)
    expect(state.players.alice.bank?.offers).toHaveLength(0)

    for (let index = 0; index < BANK_CONFIG.maxOpenOffers; index += 1) {
      state = changeFarm(
        state,
        {
          type: 'bank-create-offer',
          give: { kind: 'coins', amount: 10 + index },
          want: { kind: 'seed', cropId: 'radish', amount: 1 },
        },
        { player: alice, now: BASE_TIME + 5_000 + index },
      )
    }
    expect(() =>
      changeFarm(
        state,
        {
          type: 'bank-create-offer',
          give: { kind: 'coins', amount: 50 },
          want: { kind: 'seed', cropId: 'radish', amount: 1 },
        },
        { player: alice, now: BASE_TIME + 9_000 },
      ),
    ).toThrow('You already have the maximum open offers.')
  })

  test('partitionFarmTransition emits token deltas and legacy saves migrate cleanly', () => {
    const legacyState = seedRoomWithPlayers(alice, bob)
    delete legacyState.players.alice.bank
    expect(PlayerFarmSchema.safeParse(legacyState.players.alice).success).toBe(true)
    expect(FarmPartSchema.safeParse(splitFarmPart(legacyState.players.alice).state).success).toBe(
      true,
    )

    const deposited = partitionFarmTransition(
      viewOf(legacyState),
      { type: 'bank-deposit', amount: 100 },
      { player: alice, now: BASE_TIME },
    )
    expect(deposited.patch.tokens).toEqual([
      { ownerUid: 'alice', tokenId: FARM_TOKEN_IDS.coins, delta: -100, reason: 'bank-deposit' },
    ])
    expect(deposited.patch.parts?.get(toPartKey('alice'))?.bank?.vaultCoins).toBe(100)

    const withVault = changeFarm(
      structuredClone(legacyState),
      { type: 'bank-deposit', amount: 200 },
      { player: alice, now: BASE_TIME },
    )
    const withdrew = partitionFarmTransition(
      viewOf(withVault),
      { type: 'bank-withdraw', amount: 50 },
      { player: alice, now: BASE_TIME + HOUR },
    )
    expect(withdrew.patch.tokens).toEqual([
      { ownerUid: 'alice', tokenId: FARM_TOKEN_IDS.coins, delta: 50, reason: 'bank-withdraw' },
    ])

    const claimed = partitionFarmTransition(
      viewOf(withVault),
      { type: 'bank-claim-interest' },
      { player: alice, now: BASE_TIME + HOUR },
    )
    expect(claimed.patch.tokens).toEqual([
      { ownerUid: 'alice', tokenId: FARM_TOKEN_IDS.coins, delta: 2, reason: 'bank-claim-interest' },
    ])

    const created = partitionFarmTransition(
      viewOf(legacyState),
      {
        type: 'bank-create-offer',
        give: { kind: 'coins', amount: 80 },
        want: { kind: 'seed', cropId: 'radish', amount: 2 },
      },
      { player: alice, now: BASE_TIME },
    )
    expect(created.patch.tokens).toEqual([
      { ownerUid: 'alice', tokenId: FARM_TOKEN_IDS.coins, delta: -80, reason: 'bank-create-offer' },
    ])

    const withOffer = changeFarm(
      structuredClone(legacyState),
      {
        type: 'bank-create-offer',
        give: { kind: 'coins', amount: 80 },
        want: { kind: 'seed', cropId: 'radish', amount: 2 },
      },
      { player: alice, now: BASE_TIME },
    )
    const offerId = withOffer.players.alice.bank!.offers[0]!.id
    const cancelled = partitionFarmTransition(
      viewOf(withOffer),
      { type: 'bank-cancel-offer', offerId },
      { player: alice, now: BASE_TIME + 1_000 },
    )
    expect(cancelled.patch.tokens).toEqual([
      { ownerUid: 'alice', tokenId: FARM_TOKEN_IDS.coins, delta: 80, reason: 'bank-cancel-offer' },
    ])

    const seedForCoinOffer = changeFarm(
      structuredClone(legacyState),
      {
        type: 'bank-create-offer',
        give: { kind: 'seed', cropId: 'radish', amount: 3 },
        want: { kind: 'coins', amount: 60 },
      },
      { player: alice, now: BASE_TIME },
    )
    const swapOfferId = seedForCoinOffer.players.alice.bank!.offers[0]!.id
    const accepted = partitionFarmTransition(
      viewOf(seedForCoinOffer),
      { type: 'bank-accept-offer', ownerId: alice.uid, offerId: swapOfferId },
      { player: bob, now: BASE_TIME + 2_000 },
    )
    expect(accepted.patch.tokens).toEqual([
      { ownerUid: 'bob', tokenId: FARM_TOKEN_IDS.coins, delta: -60, reason: 'bank-accept-offer' },
      { ownerUid: 'alice', tokenId: FARM_TOKEN_IDS.coins, delta: 60, reason: 'bank-accept-offer' },
    ])

    const transfer = partitionFarmTransition(
      viewOf(legacyState),
      { type: 'bank-transfer', ownerId: bob.uid, asset: { kind: 'coins', amount: 50 } },
      { player: alice, now: BASE_TIME },
    )
    expect(transfer.patch.tokens).toEqual([
      { ownerUid: 'alice', tokenId: FARM_TOKEN_IDS.coins, delta: -50, reason: 'bank-transfer' },
      { ownerUid: 'bob', tokenId: FARM_TOKEN_IDS.coins, delta: 50, reason: 'bank-transfer' },
    ])

    const settled = applyFarmTransition(
      legacyState,
      { type: 'bank-deposit', amount: 100 },
      { player: alice, now: BASE_TIME },
    )
    expect(localizeFarmMessage('tc', settled.feedback.message)).toBe('已將 100 金幣存入銀行。')
    expect(farmActivityText('tc', 'bank-transfer', 'Bob')).toContain('Bob')
    expect(farmActivityText('en', 'bank-trade', 'Bob')).toContain('Bob')
  })

  test('renders Bank modal tabs and FarmBuildings button cleanly in English and Chinese', () => {
    const room = stockedRoom()
    room.players.bob = seedRoomWithPlayers(bob).players.bob
    room.players.bob.bank = {
      vaultCoins: 200,
      accruedInterest: 0,
      lastAccruedAt: BASE_TIME,
      exchangeDayKey: 0,
      exchangeBought: 0,
      transferDayKey: 0,
      transferredCoins: 0,
      offerSeq: 1,
      offers: [
        {
          id: 'offer-1',
          createdAt: BASE_TIME,
          give: { kind: 'coins', amount: 250 },
          want: { kind: 'seed', cropId: 'radish', amount: 2 },
        },
      ],
    }
    const overlay = overlayFor(room)
    for (const tab of ['savings', 'exchange', 'trade'] as const) {
      const en = renderFarm(
        'en',
        createElement(FarmBankModal, { overlay, meUid: alice.uid, initialTab: tab }),
      )
      const tc = renderFarm(
        'tc',
        createElement(FarmBankModal, { overlay, meUid: alice.uid, initialTab: tab }),
      )
      expect(en.text).toContain('Bank')
      expect(tc.text).toContain('農業銀行')
    }

    const ownBuildings = renderFarm(
      'en',
      createElement(FarmBuildings, {
        farm: overlay.viewedFarm,
        own: true,
        now: BASE_TIME,
        onMarket: overlay.close,
        onBarn: overlay.close,
        onDog: overlay.close,
        onPasture: overlay.close,
        onWorkshop: overlay.close,
        onPond: overlay.close,
        onDecorations: overlay.close,
        onBank: overlay.close,
        onDispatch: overlay.dispatch,
      }),
    )
    expect(ownBuildings.text).toContain('Bank')

    const visitingBuildings = renderFarm(
      'en',
      createElement(FarmBuildings, {
        farm: overlay.viewedFarm,
        own: false,
        now: BASE_TIME,
        onMarket: overlay.close,
        onBarn: overlay.close,
        onDog: overlay.close,
        onPasture: overlay.close,
        onWorkshop: overlay.close,
        onPond: overlay.close,
        onDecorations: overlay.close,
        onBank: overlay.close,
        onDispatch: overlay.dispatch,
      }),
    )
    expect(visitingBuildings.text).not.toContain('Bank')
  })

  test('transfers and accepts offers for new Lv.100 seeds into pre-Lv.100 teammate saves', () => {
    let state = seedRoomWithPlayers(alice, bob)
    state.players.alice.coins = 50_000
    state.players.alice.seeds.jasmine = 10
    state.players.alice.seeds.peony = 10
    state.players.bob.coins = 50_000
    Reflect.deleteProperty(state.players.bob.seeds, 'jasmine')
    Reflect.deleteProperty(state.players.bob.seeds, 'peony')

    state = changeFarm(
      state,
      {
        type: 'bank-transfer',
        ownerId: bob.uid,
        asset: { kind: 'seed', cropId: 'jasmine', amount: 4 },
      },
      { player: alice, now: BASE_TIME },
    )
    expect(state.players.bob.seeds.jasmine).toBe(4)

    state = changeFarm(
      state,
      {
        type: 'bank-create-offer',
        give: { kind: 'coins', amount: 500 },
        want: { kind: 'seed', cropId: 'peony', amount: 3 },
      },
      { player: bob, now: BASE_TIME + 1_000 },
    )
    const offerId = state.players.bob.bank!.offers[0]!.id
    state = changeFarm(
      state,
      { type: 'bank-accept-offer', ownerId: bob.uid, offerId },
      { player: alice, now: BASE_TIME + 2_000 },
    )
    expect(state.players.bob.seeds.peony).toBe(3)
    expect(state.players.alice.seeds.peony).toBe(7)
  })
})
