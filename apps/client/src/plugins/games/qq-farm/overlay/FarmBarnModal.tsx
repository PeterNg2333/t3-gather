import { useState } from 'react'
import { FARM_ASSET_URLS, matureCropUrl } from '../assets.manifest.ts'
import { CROP_CATALOG, CROP_IDS } from '../model/crops.catalog.ts'
import { cropName } from '../model/locale.helper.ts'
import type { CropId, FarmAction, PlayerFarm } from '../model/types.ts'
import { FarmModal } from './FarmModal.tsx'
import { FarmMarketItem } from './FarmMarketItem.tsx'
import { FarmPurchaseConfirm } from './FarmPurchaseConfirm.tsx'
import { marketText } from './market-text.helper.ts'
import { useFarmLocale } from './locale.context.ts'

interface FarmBarnContentsProps {
  myFarm: PlayerFarm | undefined
  busy: boolean
  onDispatch(action: FarmAction): void
}
const FarmBarnContents = ({ myFarm, busy, onDispatch }: FarmBarnContentsProps) => {
  const { locale, t } = useFarmLocale()
  const [pending, setPending] = useState<CropId | 'all' | null>(null)
  const crops = CROP_IDS.filter((id) => (myFarm?.barn[id] ?? 0) > 0)
  const total = crops.reduce(
    (sum, id) => sum + (myFarm?.barn[id] ?? 0) * CROP_CATALOG[id].sellPrice,
    0,
  )
  if (pending) {
    const all = pending === 'all'
    const held = all ? 1 : (myFarm?.barn[pending] ?? 0)
    const price = all ? total : CROP_CATALOG[pending].sellPrice
    return (
      <FarmPurchaseConfirm
        kind="sell"
        name={all ? t('sellAll') : cropName(locale, pending)}
        imageUrl={all ? FARM_ASSET_URLS.basket : matureCropUrl(pending)}
        offers={[{ currency: 'coins', unitPrice: price, balance: myFarm?.coins ?? 0 }]}
        fixedQuantity={all ? 1 : undefined}
        quantityLimit={held}
        disabled={busy || total === 0}
        reason={!myFarm ? t('actionBusy') : undefined}
        onCancel={() => setPending(null)}
        onConfirm={(quantity) => {
          onDispatch(all ? { type: 'sell-all' } : { type: 'sell-crop', cropId: pending, quantity })
          setPending(null)
        }}
      >
        {all && (
          <ul className="farm-trade-summary">
            {crops.map((id) => (
              <li key={id}>
                {cropName(locale, id)} ×{myFarm?.barn[id]}
              </li>
            ))}
          </ul>
        )}
      </FarmPurchaseConfirm>
    )
  }
  return crops.length === 0 ? (
    <div className="farm-empty">
      <img src={FARM_ASSET_URLS.basket} alt="" />
      <h3>{t('barnEmpty')}</h3>
      <p className="farm-muted">{t('barnHint')}</p>
    </div>
  ) : (
    <>
      <p className="farm-muted">{marketText(locale, 'sellHint')}</p>
      <div className="farm-market-grid" data-market="sell">
        {crops.map((id) => (
          <FarmMarketItem
            key={id}
            name={cropName(locale, id)}
            imageUrl={matureCropUrl(id)}
            owned={myFarm?.barn[id] ?? 0}
            price={`${t('sell')} · +${(myFarm?.barn[id] ?? 0) * CROP_CATALOG[id].sellPrice} 🪙`}
            details={<p>{t('sellPrice', { n: CROP_CATALOG[id].sellPrice })}</p>}
            disabled={busy}
            onSelect={() => setPending(id)}
          />
        ))}
      </div>
      <button
        type="button"
        className="farm-button full"
        disabled={busy}
        onClick={() => setPending('all')}
      >
        {t('sellAll')} · +{total} 🪙
      </button>
    </>
  )
}

const FarmBarnModal = ({ onClose, ...props }: FarmBarnContentsProps & { onClose(): void }) => {
  const { t } = useFarmLocale()
  return (
    <FarmModal title={t('barn')} onClose={onClose}>
      <FarmBarnContents {...props} />
    </FarmModal>
  )
}

export { FarmBarnModal, FarmBarnContents }
