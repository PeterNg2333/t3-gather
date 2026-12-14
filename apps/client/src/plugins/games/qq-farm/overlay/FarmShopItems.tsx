import { useState } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { FERTILIZER_CONFIG } from '../model/constants.ts'
import { SHOP_ITEM_CATALOG, SHOP_ITEM_IDS, SHOP_ITEM_STOCK } from '../model/shop.catalog.ts'
import { farmDuration, type FarmTextKey } from '../model/locale.helper.ts'
import type { FarmAction, PlayerFarm, ShopItemId } from '../model/types.ts'
import { FarmMarketItem } from './FarmMarketItem.tsx'
import { FarmPurchaseConfirm } from './FarmPurchaseConfirm.tsx'
import type { MarketCurrencyOffer } from './market-offer.helper.ts'
import { useFarmLocale } from './locale.context.ts'

const ITEM_KEYS: Record<ShopItemId, FarmTextKey> = {
  'fertilizer-normal': 'normal',
  'fertilizer-fast': 'fast',
  'fertilizer-instant': 'instant',
  'dog-food': 'food',
}
const ITEM_ICONS = {
  'fertilizer-normal': 'icon-fertilizer',
  'fertilizer-fast': 'icon-fertilizer-fast',
  'fertilizer-instant': 'icon-fertilizer-instant',
  'dog-food': 'icon-dog-food',
} as const

const shopItemHelp = (
  id: (typeof SHOP_ITEM_IDS)[number],
  locale: ReturnType<typeof useFarmLocale>['locale'],
  t: ReturnType<typeof useFarmLocale>['t'],
): string => {
  if (id === 'fertilizer-normal') {
    return t('normalHelp', { time: farmDuration(locale, FERTILIZER_CONFIG.normalReductionMs) })
  }
  if (id === 'fertilizer-fast') {
    return t('fastHelp', { time: farmDuration(locale, FERTILIZER_CONFIG.fastReductionMs) })
  }
  return t(id === 'dog-food' ? 'foodHelp' : 'instantHelp')
}

const FarmShopItems = ({
  myFarm,
  busy,
  onDispatch,
}: {
  myFarm: PlayerFarm | undefined
  busy: boolean
  onDispatch(action: FarmAction): void
}) => {
  const { locale, t } = useFarmLocale()
  const [pending, setPending] = useState<ShopItemId | null>(null)
  const offersFor = (id: ShopItemId): MarketCurrencyOffer[] => {
    const item = SHOP_ITEM_CATALOG[id]
    return (['coins', 'vouchers'] as const).flatMap((currency) => {
      const unitPrice = currency === 'coins' ? item.coinCost : item.voucherCost
      return unitPrice === null ? [] : [{ currency, unitPrice, balance: myFarm?.[currency] ?? 0 }]
    })
  }
  const reasonFor = (id: ShopItemId): string => {
    if (busy || !myFarm) return t('actionBusy')
    if (myFarm.items[SHOP_ITEM_STOCK[id]] >= 999) return t('marketStockFull')
    return offersFor(id).some((offer) => offer.balance >= offer.unitPrice)
      ? ''
      : t('notEnoughCoins')
  }
  if (pending)
    return (
      <FarmPurchaseConfirm
        name={t(ITEM_KEYS[pending])}
        imageUrl={FARM_ASSET_URLS[ITEM_ICONS[pending]]}
        offers={offersFor(pending)}
        quantityLimit={999 - (myFarm?.items[SHOP_ITEM_STOCK[pending]] ?? 0)}
        disabled={busy}
        reason={reasonFor(pending)}
        onCancel={() => setPending(null)}
        onConfirm={(quantity, currency) => {
          if (reasonFor(pending)) return
          onDispatch({ type: 'buy-item', itemId: pending, quantity, currency })
          setPending(null)
        }}
      />
    )
  return (
    <div className="farm-market-grid" data-market="tools">
      {SHOP_ITEM_IDS.map((id) => {
        const help = shopItemHelp(id, locale, t)
        const offers = offersFor(id)
        const reason = reasonFor(id)
        return (
          <FarmMarketItem
            key={id}
            name={t(ITEM_KEYS[id])}
            imageUrl={FARM_ASSET_URLS[ITEM_ICONS[id]]}
            owned={myFarm?.items[SHOP_ITEM_STOCK[id]] ?? 0}
            price={offers
              .map((offer) => `${offer.unitPrice} ${offer.currency === 'coins' ? '🪙' : '🎟'}`)
              .join(' / ')}
            details={<p>{help}</p>}
            disabled={!!reason}
            reason={reason}
            onSelect={() => setPending(id)}
          />
        )
      })}
    </div>
  )
}

export { FarmShopItems }
