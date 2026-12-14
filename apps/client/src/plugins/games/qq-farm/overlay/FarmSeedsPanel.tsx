import { useState } from 'react'
import { matureCropUrl } from '../assets.manifest.ts'
import { CROP_CATALOG, CROP_IDS } from '../model/crops.catalog.ts'
import { cropName, farmDuration, soilName } from '../model/locale.helper.ts'
import { soilTierRank } from '../model/land.catalog.ts'
import type { CropId, FarmAction, PlayerFarm, PlotState } from '../model/types.ts'
import { FarmMarketItem } from './FarmMarketItem.tsx'
import { FarmPurchaseConfirm } from './FarmPurchaseConfirm.tsx'
import { seedOffer } from './seed-offer.helper.ts'
import { useFarmLocale } from './locale.context.ts'

interface FarmSeedsPanelProps {
  farm: PlayerFarm | undefined
  busy: boolean
  mode: 'plant' | 'shop'
  plot?: PlotState
  onPlant(crop: CropId): void
  onDispatch(action: FarmAction): void
}

const resolveSeedPriceLabel = ({
  locked,
  crop,
  mode,
  owned,
  t,
}: {
  locked: boolean
  crop: (typeof CROP_CATALOG)[keyof typeof CROP_CATALOG]
  mode: 'shop' | 'plant'
  owned: number
  t: ReturnType<typeof useFarmLocale>['t']
}): string => {
  if (locked) return t('unlockLevel', { n: crop.unlockLevel })
  if (crop.source === 'workshop') return t('workshopOnly')
  if (mode === 'plant' && owned > 0) return t('plant')
  return `${crop.seedCost} 🪙`
}

const FarmSeedsPanel = ({ farm, busy, mode, plot, onPlant, onDispatch }: FarmSeedsPanelProps) => {
  const { locale, t } = useFarmLocale()
  const [pending, setPending] = useState<CropId | null>(null)
  const [showLocked, setShowLocked] = useState(false)
  const level = farm?.level ?? 1
  const reasonFor = (id: CropId): string => {
    const { crop, locked, owned } = seedOffer(farm, id)
    if (busy || !farm) return t('actionBusy')
    if (locked) return t('unlockLevel', { n: crop.unlockLevel })
    if (mode === 'plant' && plot && soilTierRank(plot.soil) < soilTierRank(crop.minSoil))
      return t('soilRequired', { soil: soilName(locale, crop.minSoil) })
    if (mode === 'plant' && owned > 0) return ''
    if (crop.source === 'workshop') return t('workshopOnly')
    if (owned >= 999) return t('marketStockFull')
    return (farm?.coins ?? 0) < crop.seedCost ? t('notEnoughCoins') : ''
  }
  if (pending) {
    const { crop, owned } = seedOffer(farm, pending)
    return (
      <FarmPurchaseConfirm
        name={cropName(locale, pending)}
        imageUrl={matureCropUrl(pending)}
        offers={[{ currency: 'coins', unitPrice: crop.seedCost, balance: farm?.coins ?? 0 }]}
        quantityLimit={mode === 'plant' ? 1 : 999 - owned}
        reason={reasonFor(pending)}
        disabled={busy}
        onCancel={() => setPending(null)}
        onConfirm={(quantity) => {
          if (reasonFor(pending)) return
          if (mode === 'plant') {
            if (!plot) onDispatch({ type: 'buy-seed', cropId: pending, quantity: 1 })
            onPlant(pending)
          } else onDispatch({ type: 'buy-seed', cropId: pending, quantity })
          setPending(null)
        }}
      >
        {mode === 'plant' && <p>{t('marketBuyAndPlant')}</p>}
      </FarmPurchaseConfirm>
    )
  }
  return (
    <>
      <p className="farm-muted farm-market-hint">
        {t(mode === 'plant' ? 'marketChooseSeed' : 'marketCatalogHint')}
      </p>
      <div className="farm-market-grid" data-market="seeds">
        {CROP_IDS.filter((id) => showLocked || CROP_CATALOG[id].unlockLevel <= level).map((id) => {
          const { crop, owned, locked } = seedOffer(farm, id)
          const reason = reasonFor(id)
          return (
            <FarmMarketItem
              key={id}
              name={cropName(locale, id)}
              imageUrl={matureCropUrl(id)}
              owned={owned}
              disabled={!!reason}
              reason={reason}
              price={resolveSeedPriceLabel({ locked, crop, mode, owned, t })}
              details={
                <>
                  <p>
                    {farmDuration(locale, crop.growthSeconds * 1000)} ·{' '}
                    {t('seasons', { n: crop.seasons })}
                  </p>
                  <p>
                    {t('yield', { n: crop.baseYield })} · {crop.harvestXp} {t('xpUnit')}
                  </p>
                  <p>{t('sellPrice', { n: crop.sellPrice })}</p>
                  <p>{t('soilRequired', { soil: soilName(locale, crop.minSoil) })}</p>
                </>
              }
              onSelect={() => {
                if (mode === 'plant' && owned > 0) onPlant(id)
                else setPending(id)
              }}
            >
              {mode === 'shop' && owned > 0 && !locked && (
                <button
                  type="button"
                  className="farm-market-plant"
                  disabled={busy}
                  onClick={() => onPlant(id)}
                >
                  {t('plant')}
                </button>
              )}
            </FarmMarketItem>
          )
        })}
      </div>
      <button type="button" className="farm-link" onClick={() => setShowLocked(!showLocked)}>
        {t(showLocked ? 'hideLocked' : 'showLocked')}
      </button>
    </>
  )
}

export { FarmSeedsPanel }
