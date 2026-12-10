import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { POND_CATALOG } from '../model/pond.catalog.ts'
import { canScoopFish } from '../model/production-view.helper.ts'
import { farmCountdown, type FarmTextKey } from '../model/locale.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { PondFishSlot } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const fishRemaining = (fish: PondFishSlot, now: number): number =>
  Math.max(0, fish.placedAt + POND_CATALOG[fish.fishId].growMs - now)

const harvestBlock = (
  busy: boolean,
  ready: boolean,
  full: boolean,
  reserved: boolean,
): FarmTextKey | null => {
  if (busy) return 'actionBusy'
  if (!ready) return 'fishGrowing'
  if (full) return 'inventoryFull'
  if (reserved) return 'reserved'
  return null
}

const FarmPondFish = ({
  overlay,
  stock,
  fish,
  busy,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  fish: PondFishSlot
  busy: boolean
}) => {
  const { locale, t } = useFarmLocale()
  const spec = POND_CATALOG[fish.fishId]
  const remaining = fishRemaining(fish, overlay.now)
  const ready = remaining === 0
  const ownerFull = (stock.fish[fish.fishId] ?? 0) + spec.harvestQty - fish.stolenCount > 999
  const visitorFull = (overlay.myFarm?.production?.fish[fish.fishId] ?? 0) >= 999
  const full = overlay.own ? ownerFull : visitorFull
  const reserved = !overlay.own && !canScoopFish(fish, overlay.myFarm?.seat, overlay.now)
  const reason = harvestBlock(busy, ready, full, reserved)
  return (
    <>
      <strong>{t(fish.fishId)}</strong>
      <p role="status">
        {ready
          ? t('fishReady', { n: spec.harvestQty - fish.stolenCount })
          : farmCountdown(locale, remaining)}
      </p>
      <progress aria-label={t('growing')} max={spec.growMs} value={spec.growMs - remaining} />
      <button
        type="button"
        className="farm-button"
        disabled={reason !== null}
        title={t(reason ?? 'hintCollect')}
        onClick={() =>
          overlay.dispatch(
            overlay.own
              ? { type: 'harvest-fish', slot: fish.slot }
              : { type: 'steal-fish', slot: fish.slot, ownerId: overlay.snapshot.ownerId },
          )
        }
      >
        {t(overlay.own ? 'harvestFish' : 'scoopFish')}
      </button>
      {ready && full && <small>{t('inventoryFull')}</small>}
      {ready && reserved && <small>{t('reserved')}</small>}
    </>
  )
}

const FarmPondSlot = ({
  overlay,
  stock,
  slot,
  selected,
  busy,
  onSelect,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  slot: number
  selected: number | null
  busy: boolean
  onSelect(slot: number): void
}) => {
  const { t } = useFarmLocale()
  const fish = stock.pondSlots.find((entry) => entry.slot === slot)
  const locked = slot >= stock.pondLevel * 2
  const ready = fish ? fishRemaining(fish, overlay.now) === 0 : false
  const reason = locked ? 'pondSlotLocked' : fish ? 'pondSlotOccupied' : 'selectPondSlot'
  return (
    <article
      className="farm-pond-slot"
      data-selected={selected === slot}
      data-state={locked ? 'locked' : fish ? (ready ? 'ready' : 'growing') : 'empty'}
      aria-label={t('pondSlot', { n: slot + 1 })}
    >
      <button
        type="button"
        aria-label={t('pondSlot', { n: slot + 1 })}
        aria-pressed={selected === slot}
        title={t(reason)}
        disabled={locked || !overlay.own || Boolean(fish)}
        onClick={() => onSelect(slot)}
      >
        {fish ? (
          <img src={FARM_ASSET_URLS[`fish-${fish.fishId}`]} alt={t(fish.fishId)} />
        ) : (
          <span>{t(locked ? 'locked' : 'empty')}</span>
        )}
        <small>{t('pondSlot', { n: slot + 1 })}</small>
      </button>
      {fish && <FarmPondFish overlay={overlay} stock={stock} fish={fish} busy={busy} />}
    </article>
  )
}

export { FarmPondSlot }
