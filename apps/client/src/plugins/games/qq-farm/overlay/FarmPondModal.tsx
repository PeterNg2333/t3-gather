import { useState } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { FISH_IDS, POND_CATALOG, POND_UPGRADES } from '../model/pond.catalog.ts'
import { projectProduction } from '../model/production-view.helper.ts'
import { farmCountdown } from '../model/locale.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'
import { FarmModal } from './FarmModal.tsx'
import { FarmPondSlot } from './FarmPondSlot.tsx'

const FarmPondContents = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { locale, t } = useFarmLocale()
  const [selected, select] = useState<number | null>(null)
  const stock = projectProduction(overlay.viewedFarm, overlay.now)
  const farm = overlay.viewedFarm
  const busy = overlay.snapshot.busy || !farm || !overlay.myFarm
  const upgrade = POND_UPGRADES[stock.pondLevel]
  const capacity = stock.pondLevel * 2
  const selectedFish = stock.pondSlots.some((fish) => fish.slot === selected)
  return (
    <>
      <p>{t('pondCapacity', { level: stock.pondLevel, slots: capacity })}</p>
      <div className="farm-pond-slots">
        {Array.from({ length: 6 }, (_, slot) => (
          <FarmPondSlot
            key={slot}
            overlay={overlay}
            stock={stock}
            slot={slot}
            selected={selected}
            select={select}
          />
        ))}
      </div>
      {overlay.own && upgrade && (
        <div className="farm-upgrade-offer">
          <span>{t('levelCost', { level: upgrade.level, n: upgrade.cost })}</span>
          <button
            className="farm-button secondary"
            type="button"
            disabled={
              busy || (farm?.level ?? 1) < upgrade.level || (farm?.coins ?? 0) < upgrade.cost
            }
            onClick={() => overlay.dispatch({ type: 'upgrade-pond' })}
          >
            {t('upgradePond')}
          </button>
        </div>
      )}
      <p>{t('pondFarmingHint')}</p>
      {overlay.own && (selected === null || selectedFish) && <p>{t('choosePondSlot')}</p>}
      {FISH_IDS.map((id) => {
        const spec = POND_CATALOG[id]
        const held = stock.fish[id] ?? 0
        return (
          <article className="farm-catalog-row" key={id} data-fish={id}>
            <img src={FARM_ASSET_URLS[`fish-${id}`]} alt="" />
            <div>
              <strong>{t(id)}</strong>
              <small>
                {t('fryCost', { coins: spec.fryCost, time: farmCountdown(locale, spec.growMs) })}
              </small>
              <small>{t('fishReturn', { quantity: spec.harvestQty, coins: spec.sellPrice })}</small>
              <small>{t('stockHeld', { n: held })}</small>
              {overlay.own && (
                <div className="farm-actions">
                  <button
                    type="button"
                    className="farm-button"
                    disabled={
                      busy ||
                      selected === null ||
                      selectedFish ||
                      selected >= capacity ||
                      (farm?.level ?? 1) < spec.level ||
                      (farm?.coins ?? 0) < spec.fryCost
                    }
                    onClick={() => {
                      if (selected !== null)
                        overlay.dispatch({ type: 'plant-fry', slot: selected, fishId: id })
                    }}
                  >
                    {t('plantFry', { name: t(id) })}
                  </button>
                  <button
                    className="farm-button secondary"
                    type="button"
                    disabled={busy || held === 0}
                    onClick={() => overlay.dispatch({ type: 'sell-fish', fishId: id })}
                  >
                    {t('sell')}
                  </button>
                </div>
              )}
              {(farm?.level ?? 1) < spec.level && (
                <small>{t('requiresLevel', { n: spec.level })}</small>
              )}
            </div>
          </article>
        )
      })}
    </>
  )
}
const FarmPondModal = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  return (
    <FarmModal title={t('fishingPond')} onClose={overlay.close}>
      <FarmPondContents overlay={overlay} />
    </FarmModal>
  )
}
export { FarmPondModal, FarmPondContents }
