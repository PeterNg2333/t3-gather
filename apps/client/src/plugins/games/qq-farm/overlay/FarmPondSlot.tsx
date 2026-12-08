import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { POND_CATALOG } from '../model/pond.catalog.ts'
import { canScoopFish } from '../model/production-view.helper.ts'
import { farmCountdown } from '../model/locale.helper.ts'
import type { PondFishSlot } from '../model/types.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const FarmPondFishProgress = ({ fish, remaining }: { fish: PondFishSlot; remaining: number }) => {
  const { locale, t } = useFarmLocale()
  const spec = POND_CATALOG[fish.fishId]
  return (
    <>
      <strong>{t(fish.fishId)}</strong>
      <p role="status">
        {remaining === 0
          ? t('fishReady', { n: spec.harvestQty - fish.stolenCount })
          : farmCountdown(locale, remaining)}
      </p>
      <progress aria-label={t('growing')} max={spec.growMs} value={spec.growMs - remaining} />
    </>
  )
}

const FarmPondFish = ({
  overlay,
  stock,
  fish,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  fish: PondFishSlot
}) => {
  const { t } = useFarmLocale()
  const spec = POND_CATALOG[fish.fishId]
  const remaining = Math.max(0, fish.placedAt + spec.growMs - overlay.now)
  const ready = remaining === 0
  const scoop = canScoopFish(fish, overlay.myFarm?.seat, overlay.now)
  const full = (stock.fish[fish.fishId] ?? 0) + spec.harvestQty - fish.stolenCount > 999
  const visitorFull = (overlay.myFarm?.production?.fish[fish.fishId] ?? 0) >= 999
  const inventoryFull = overlay.own ? full : visitorFull
  const busy = overlay.snapshot.busy || !overlay.viewedFarm || !overlay.myFarm
  const collect = () =>
    overlay.dispatch(
      overlay.own
        ? { type: 'harvest-fish', slot: fish.slot }
        : { type: 'steal-fish', slot: fish.slot, ownerId: overlay.snapshot.ownerId },
    )
  return (
    <>
      <FarmPondFishProgress fish={fish} remaining={remaining} />
      <button
        type="button"
        className="farm-button"
        disabled={busy || !ready || inventoryFull || (!overlay.own && !scoop)}
        onClick={collect}
      >
        {t(overlay.own ? 'harvestFish' : 'scoopFish')}
      </button>
      {ready && inventoryFull && <small>{t('inventoryFull')}</small>}
      {ready && !overlay.own && !scoop && <small>{t('reserved')}</small>}
    </>
  )
}
const FarmPondSlot = ({
  overlay,
  stock,
  slot,
  selected,
  select,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  slot: number
  selected: number | null
  select: (slot: number) => void
}) => {
  const { t } = useFarmLocale()
  const fish = stock.pondSlots.find((entry) => entry.slot === slot)
  const ready = fish ? fish.placedAt + POND_CATALOG[fish.fishId].growMs <= overlay.now : false
  const locked = slot >= stock.pondLevel * 2
  return (
    <article
      className="farm-pond-slot"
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
      {fish && <FarmPondFish overlay={overlay} stock={stock} fish={fish} />}
    </article>
  )
}
export { FarmPondSlot }
