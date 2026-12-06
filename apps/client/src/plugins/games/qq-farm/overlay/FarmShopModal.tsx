import { useState } from 'react'
import { FARM_ASSET_URLS } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { FERTILIZER_CONFIG } from '@/plugins/games/qq-farm/model/constants.ts'
import {
  SHOP_ITEM_CATALOG,
  SHOP_ITEM_IDS,
  SHOP_ITEM_STOCK,
} from '@/plugins/games/qq-farm/model/shop.catalog.ts'
import { farmDuration, type FarmTextKey } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type {
  CropId,
  FarmAction,
  PlayerFarm,
  ShopItemId,
} from '@/plugins/games/qq-farm/model/types.ts'
import { FarmModal } from './FarmModal.tsx'
import { FarmSeedsPanel } from './FarmSeedsPanel.tsx'
import { useFarmLocale } from './locale.context.ts'

interface FarmShopModalProps {
  myFarm: PlayerFarm | undefined
  busy: boolean
  onDispatch(action: FarmAction): void
  onSelectSeed(crop: CropId): void
  onClose(): void
  onOpenDog(): void
}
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
const FarmShopModal = (props: FarmShopModalProps) => {
  const { locale, t } = useFarmLocale()
  const [tab, setTab] = useState<'seeds' | 'items'>('seeds')
  return (
    <FarmModal title={t('market')} onClose={props.onClose}>
      <div className="farm-tabs">
        <button type="button" aria-pressed={tab === 'seeds'} onClick={() => setTab('seeds')}>
          {t('seeds')}
        </button>
        <button type="button" aria-pressed={tab === 'items'} onClick={() => setTab('items')}>
          {t('tools')}
        </button>
        <button type="button" onClick={props.onOpenDog}>
          {t('pets')}
        </button>
      </div>
      {tab === 'seeds' ? (
        <FarmSeedsPanel
          farm={props.myFarm}
          busy={props.busy}
          mode="shop"
          onDispatch={props.onDispatch}
          onPlant={props.onSelectSeed}
        />
      ) : (
        SHOP_ITEM_IDS.map((id) => {
          const item = SHOP_ITEM_CATALOG[id]
          const help =
            id === 'fertilizer-normal'
              ? t('normalHelp', { time: farmDuration(locale, FERTILIZER_CONFIG.normalReductionMs) })
              : id === 'fertilizer-fast'
                ? t('fastHelp', { time: farmDuration(locale, FERTILIZER_CONFIG.fastReductionMs) })
                : t(id === 'dog-food' ? 'foodHelp' : 'instantHelp')
          return (
            <div className="farm-row" key={id}>
              <img src={FARM_ASSET_URLS[ITEM_ICONS[id]]} alt="" />
              <div className="farm-row-main">
                <strong>
                  {t(ITEM_KEYS[id])} ×{props.myFarm?.items[SHOP_ITEM_STOCK[id]] ?? 0}
                </strong>
                <span className="farm-muted">{help}</span>
                <div className="farm-actions">
                  {(['coins', 'vouchers'] as const).map((currency) => {
                    const price = currency === 'coins' ? item.coinCost : item.voucherCost
                    return price === null ? null : (
                      <button
                        key={currency}
                        type="button"
                        className={'farm-button ' + (currency === 'vouchers' ? 'voucher' : '')}
                        disabled={props.busy || (props.myFarm?.[currency] ?? 0) < price}
                        onClick={() =>
                          props.onDispatch({ type: 'buy-item', itemId: id, quantity: 1, currency })
                        }
                      >
                        {t('buy')} · {price} {currency === 'coins' ? '🪙' : '🎟'}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )
        })
      )}
    </FarmModal>
  )
}
export { FarmShopModal }
