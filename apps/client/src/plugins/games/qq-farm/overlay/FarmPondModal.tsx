import { useState } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { FISH_IDS, POND_CATALOG, POND_UPGRADES } from '../model/pond.catalog.ts'
import { canScoopFish, projectProduction } from '../model/production-view.helper.ts'
import { farmCountdown } from '../model/locale.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'
import { FarmModal } from './FarmModal.tsx'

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
        {Array.from({ length: 6 }, (_, slot) => {
          const fish = stock.pondSlots.find((entry) => entry.slot === slot)
          const spec = fish ? POND_CATALOG[fish.fishId] : undefined
          const remaining =
            fish && spec ? Math.max(0, fish.placedAt + spec.growMs - overlay.now) : 0
          const ready = Boolean(fish && remaining === 0)
          const locked = slot >= capacity
          const scoop = fish ? canScoopFish(fish, overlay.myFarm?.seat, overlay.now) : false
          const full = fish
            ? (stock.fish[fish.fishId] ?? 0) + (spec?.harvestQty ?? 0) - fish.stolenCount > 999
            : false
          const visitorFull = fish
            ? (overlay.myFarm?.production?.fish[fish.fishId] ?? 0) >= 999
            : false
          return (
            <article
              className="farm-pond-slot"
              key={slot}
              data-state={locked ? 'locked' : fish ? (ready ? 'ready' : 'growing') : 'empty'}
              aria-label={t('pondSlot', { n: slot + 1 })}
            >
              <button
                type="button"
                aria-label={t('pondSlot', { n: slot + 1 })}
                aria-pressed={selected === slot}
                disabled={locked || !overlay.own || Boolean(fish)}
                onClick={() => select(slot)}
              >
                {fish ? (
                  <img src={FARM_ASSET_URLS[`fish-${fish.fishId}`]} alt={t(fish.fishId)} />
                ) : (
                  <span>{t(locked ? 'locked' : 'empty')}</span>
                )}
              </button>
              {fish && spec && (
                <>
                  <strong>{t(fish.fishId)}</strong>
                  <p role="status">
                    {ready
                      ? t('fishReady', { n: spec.harvestQty - fish.stolenCount })
                      : farmCountdown(locale, remaining)}
                  </p>
                  <progress
                    aria-label={t('growing')}
                    max={spec.growMs}
                    value={spec.growMs - remaining}
                  />
                  <button
                    type="button"
                    className="farm-button"
                    disabled={busy || !ready || (overlay.own ? full : !scoop || visitorFull)}
                    onClick={() =>
                      overlay.dispatch(
                        overlay.own
                          ? { type: 'harvest-fish', slot }
                          : { type: 'steal-fish', slot, ownerId: overlay.snapshot.ownerId },
                      )
                    }
                  >
                    {t(overlay.own ? 'harvestFish' : 'scoopFish')}
                  </button>
                  {ready && (overlay.own ? full : visitorFull) && (
                    <small>{t('inventoryFull')}</small>
                  )}
                  {ready && !overlay.own && !scoop && <small>{t('reserved')}</small>}
                </>
              )}
            </article>
          )
        })}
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
