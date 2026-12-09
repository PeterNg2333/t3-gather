import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { FISH_IDS, POND_CATALOG } from '../model/pond.catalog.ts'
import { farmCountdown, type FarmTextKey } from '../model/locale.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { FishId } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const fryStockBlock = (
  overlay: FarmOverlayModel,
  stock: ReadyProduction,
  id: FishId,
  selected: number | null,
): FarmTextKey | null => {
  const farm = overlay.viewedFarm
  const spec = POND_CATALOG[id]
  if (overlay.snapshot.busy || !farm || !overlay.myFarm) return 'actionBusy'
  if (farm.level < spec.level) return 'requiresFarmLevel'
  const capacity = stock.pondLevel * 2
  if (stock.pondSlots.length >= capacity) return 'pondFull'
  if (selected === null || selected >= capacity) return 'choosePondSlot'
  if (stock.pondSlots.some((fish) => fish.slot === selected)) return 'choosePondSlot'
  if (farm.coins < spec.fryCost) return 'notEnoughCoins'
  return null
}

const FarmFryOffer = ({
  overlay,
  stock,
  id,
  selected,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  id: FishId
  selected: number | null
}) => {
  const { locale, t } = useFarmLocale()
  const spec = POND_CATALOG[id]
  const blocked = fryStockBlock(overlay, stock, id, selected)
  const reason = blocked ? t(blocked, { n: spec.level }) : ''
  return (
    <article className="farm-catalog-row farm-fry-offer" data-fish={id}>
      <img src={FARM_ASSET_URLS[`fish-${id}`]} alt="" />
      <div>
        <strong>{t(id)}</strong>
        <small>
          {t('fryCost', { coins: spec.fryCost, time: farmCountdown(locale, spec.growMs) })}
        </small>
        <small>{t('fishReturn', { quantity: spec.harvestQty, coins: spec.sellPrice })}</small>
      </div>
      <div className="farm-fry-action">
        <button
          type="button"
          className="farm-button"
          aria-label={t('stockFryFor', { name: t(id) })}
          title={reason || t('stockFryFor', { name: t(id) })}
          disabled={blocked !== null}
          onClick={() => {
            if (selected !== null)
              overlay.dispatch({ type: 'plant-fry', slot: selected, fishId: id })
          }}
        >
          {t('stockFry')}
        </button>
        <small>{reason || t('selectedPondSlot', { n: (selected ?? 0) + 1 })}</small>
      </div>
    </article>
  )
}

const FarmFishNursery = ({
  overlay,
  stock,
  selected,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  selected: number | null
}) => {
  const { t } = useFarmLocale()
  const full = stock.pondSlots.length >= stock.pondLevel * 2
  const occupied = stock.pondSlots.some((fish) => fish.slot === selected)
  return (
    <section className="farm-fish-nursery" aria-label={t('fishNursery')}>
      <p className="farm-pond-selection" role="status">
        {full
          ? t('pondFull')
          : selected === null || occupied
            ? t('choosePondSlot')
            : t('selectedPondSlot', { n: selected + 1 })}
      </p>
      {FISH_IDS.map((id) => (
        <FarmFryOffer key={id} overlay={overlay} stock={stock} id={id} selected={selected} />
      ))}
    </section>
  )
}

const FarmFishStorage = ({
  overlay,
  stock,
  busy,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  busy: boolean
}) => {
  const { t } = useFarmLocale()
  return (
    <section aria-label={t('fishStorage')}>
      {FISH_IDS.map((id) => {
        const held = stock.fish[id] ?? 0
        return (
          <article className="farm-catalog-row farm-fish-stock" key={id} data-fish={id}>
            <img src={FARM_ASSET_URLS[`fish-${id}`]} alt="" />
            <div>
              <strong>{t(id)}</strong>
              <small>{t('stockHeld', { n: held })}</small>
              <small>{t('fishSellValue', { n: POND_CATALOG[id].sellPrice })}</small>
            </div>
            {overlay.own && (
              <button
                className="farm-button secondary"
                type="button"
                disabled={busy || held === 0}
                title={busy ? t('actionBusy') : held === 0 ? t('noFishStock') : t('sellFishStock')}
                onClick={() => overlay.dispatch({ type: 'sell-fish', fishId: id })}
              >
                {t('sell')}
              </button>
            )}
          </article>
        )
      })}
    </section>
  )
}

export { FarmFishNursery, FarmFishStorage }
