import { useState } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { ANIMAL_CATALOG, ANIMAL_IDS } from '../model/pasture.catalog.ts'
import { getProgress } from '../model/progression.helper.ts'
import { enclosureCapacity } from '../model/pasture.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { Enclosure } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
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
  const { t } = useFarmLocale()
  const [tab, setTab] = useState<Enclosure>(initialTab)
  const farm = overlay.viewedFarm
  const capacity = enclosureCapacity(farm, stock, tab)
  const used = stock.animals.filter((animal) => animal.enclosure === tab).length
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
      {ANIMAL_IDS.filter((id) => ANIMAL_CATALOG[id].enclosure === tab).map((id) => {
        const spec = ANIMAL_CATALOG[id]
        const locked = getProgress(farm, 'pasture').level < spec.level
        const reason =
          overlay.snapshot.busy || !farm
            ? t('actionBusy')
            : locked
              ? t('requiresPastureLevel', { n: spec.level })
              : used >= capacity
                ? t('enclosureFull')
                : farm.coins < spec.cost
                  ? t('notEnoughCoins')
                  : ''
        return (
          <article className="farm-catalog-row" key={id} data-species={id}>
            <img src={FARM_ASSET_URLS[`actor-${id}`]} alt="" />
            <div>
              <strong>{t(id)}</strong>
              <small>{t('pastureLevelCost', { level: spec.level, n: spec.cost })}</small>
              <button
                type="button"
                className="farm-production-button"
                aria-label={t('animalPurchase', { name: t(id) })}
                title={reason || t('hintShop')}
                disabled={
                  !overlay.own ||
                  overlay.snapshot.busy ||
                  !farm ||
                  locked ||
                  farm.coins < spec.cost ||
                  used >= capacity
                }
                onClick={() => overlay.dispatch({ type: 'buy-animal', species: id })}
              >
                {used >= capacity ? t('enclosureFull') : t('animalPurchase', { name: t(id) })}
              </button>
              {reason && <small>{reason}</small>}
            </div>
          </article>
        )
      })}
    </>
  )
}
export { FarmPastureShopModal }
