import { useState } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { ANIMAL_CATALOG, ANIMAL_IDS } from '../model/pasture.catalog.ts'
import { getProgress } from '../model/progression.helper.ts'
import { enclosureCapacity } from '../model/pasture.helper.ts'
import { farmDuration } from '../model/locale.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { AnimalId, Enclosure } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { FarmMarketItem } from './FarmMarketItem.tsx'
import { FarmPurchaseConfirm } from './FarmPurchaseConfirm.tsx'
import { marketText } from './market-text.helper.ts'
import { useFarmLocale } from './locale.context.ts'

const FarmPastureShopModal = ({
  overlay,
  stock,
  initialTab = 'nest',
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  initialTab?: Enclosure
}) => {
  const { locale, t } = useFarmLocale()
  const [tab, setTab] = useState<Enclosure>(initialTab)
  const [pending, setPending] = useState<AnimalId | null>(null)
  const farm = overlay.viewedFarm
  const capacity = enclosureCapacity(farm, stock, tab)
  const used = stock.animals.filter((animal) => animal.enclosure === tab).length
  const reasonFor = (id: AnimalId): string => {
    const spec = ANIMAL_CATALOG[id]
    if (!overlay.own) return t('ownFarmOnly')
    if (overlay.snapshot.busy || !farm) return t('actionBusy')
    if (getProgress(farm, 'pasture').level < spec.level)
      return t('requiresPastureLevel', { n: spec.level })
    if (
      stock.animals.filter((animal) => animal.enclosure === spec.enclosure).length >=
      enclosureCapacity(farm, stock, spec.enclosure)
    )
      return t('enclosureFull')
    return farm.coins < spec.cost ? t('notEnoughCoins') : ''
  }
  if (pending)
    return (
      <FarmPurchaseConfirm
        name={t(pending)}
        imageUrl={FARM_ASSET_URLS[`actor-${pending}`]}
        offers={[
          { currency: 'coins', unitPrice: ANIMAL_CATALOG[pending].cost, balance: farm?.coins ?? 0 },
        ]}
        reason={reasonFor(pending)}
        disabled={overlay.snapshot.busy}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (reasonFor(pending)) return
          overlay.dispatch({ type: 'buy-animal', species: pending })
          setPending(null)
        }}
      />
    )
  return (
    <>
      <div className="farm-tabs" role="group" aria-label={t('animalShop')}>
        {(['nest', 'pen'] as const).map((name) => (
          <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>
            {t(name)}
          </button>
        ))}
      </div>
      <p>{t('enclosureCapacity', { name: t(tab), used, capacity })}</p>
      <p className="farm-muted">{marketText(locale, 'catalogHint')}</p>
      <div className="farm-market-grid" data-market="animals">
        {ANIMAL_IDS.filter((id) => ANIMAL_CATALOG[id].enclosure === tab).map((id) => {
          const spec = ANIMAL_CATALOG[id]
          const reason = reasonFor(id)
          return (
            <FarmMarketItem
              key={id}
              species={id}
              name={t(id)}
              imageUrl={FARM_ASSET_URLS[`actor-${id}`]}
              price={t('pastureLevelCost', { level: spec.level, n: spec.cost })}
              reason={reason}
              disabled={!!reason}
              onSelect={() => setPending(id)}
              details={
                <>
                  <p>
                    {t(spec.enclosure)} · {farmDuration(locale, spec.growMs)}
                  </p>
                  <p>
                    {farmDuration(locale, spec.cycleMs)} · ×{spec.maxCycles}
                  </p>
                  <p>
                    {t(spec.byproductId)} ×{spec.batchQty} · {spec.byproductPrice} 🪙
                  </p>
                </>
              }
            />
          )
        })}
      </div>
    </>
  )
}
export { FarmPastureShopModal }
