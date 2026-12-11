import { useEffect, useState, type CSSProperties } from 'react'
import { observeViewActivity } from '@/shared/helpers/view-activity.helper.ts'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { POND_CATALOG, fishGrowMs } from '../model/pond.catalog.ts'
import { canScoopFish, projectProduction } from '../model/production-view.helper.ts'
import { farmCountdown } from '../model/locale.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { PondFishSlot } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'
import { fishHarvestBlock } from './pond-trade.helper.ts'

const POND_POSITIONS = [
  { x: 20, y: 30 },
  { x: 57, y: 70 },
  { x: 70, y: 30 },
  { x: 32, y: 70 },
  { x: 45, y: 30 },
  { x: 82, y: 70 },
] as const

const FarmPondSwimmer = ({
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
  const remaining = Math.max(0, fish.placedAt + fishGrowMs(fish) - overlay.now)
  const ready = remaining === 0
  const position = POND_POSITIONS[fish.slot]
  const full = overlay.own
    ? (stock.fish[fish.fishId] ?? 0) + spec.harvestQty - fish.stolenCount > 999
    : (overlay.myFarm?.production?.fish[fish.fishId] ?? 0) >= 999
  const reserved = !overlay.own && !canScoopFish(fish, overlay.myFarm?.seat, overlay.now)
  const blocked = fishHarvestBlock(busy, ready, full, reserved)
  const status = ready
    ? t('fishReady', { n: spec.harvestQty - fish.stolenCount })
    : farmCountdown(locale, remaining)
  return (
    <div
      className="farm-pond-swimmer"
      data-fish={fish.fishId}
      data-state={ready ? 'ready' : 'growing'}
      style={
        {
          left: `${position.x}%`,
          top: `${position.y}%`,
          '--fish-duration': `${12 + fish.slot * 2}s`,
          '--fish-delay': `${-fish.slot * 3}s`,
        } as CSSProperties
      }
    >
      <button
        type="button"
        className="farm-pond-fish"
        aria-label={`${t('pondSlot', { n: fish.slot + 1 })} · ${t(fish.fishId)} · ${status}`}
        aria-disabled={blocked !== null}
        title={t(blocked ?? 'hintCollect')}
        onClick={() => {
          if (blocked) return
          overlay.dispatch(
            overlay.own
              ? { type: 'harvest-fish', slot: fish.slot }
              : { type: 'steal-fish', slot: fish.slot, ownerId: overlay.snapshot.ownerId },
          )
        }}
      >
        <span className="farm-pond-ripple" aria-hidden="true" />
        <img src={FARM_ASSET_URLS[`fish-${fish.fishId}`]} alt="" />
        <span className="farm-pond-fish-status">
          {ready ? '✓ ' : ''}
          {status}
        </span>
        <span className="farm-pond-fish-name">
          {t(fish.fishId)} · {t('pondSlot', { n: fish.slot + 1 })}
        </span>
      </button>
    </div>
  )
}

const FarmPondWater = ({ overlay, onStock }: { overlay: FarmOverlayModel; onStock(): void }) => {
  const { t } = useFarmLocale()
  const [active, setActive] = useState(true)
  const stock = projectProduction(overlay.viewedFarm, overlay.now)
  const busy = overlay.snapshot.busy || !overlay.myFarm || !overlay.viewedFarm
  useEffect(() => observeViewActivity((activity) => setActive(activity === 'active')), [])
  return (
    <div className="farm-pond-water" data-moving={active} aria-label={t('fishingPond')}>
      <span className="farm-pond-reed farm-pond-reed-left" aria-hidden="true">
        ❧
      </span>
      <span className="farm-pond-reed farm-pond-reed-right" aria-hidden="true">
        ❧
      </span>
      {stock.pondSlots.length === 0 && (
        <div className="farm-pond-empty">
          <p>{t('pondEmptyHint')}</p>
          {overlay.own && (
            <button className="farm-button" type="button" onClick={onStock}>
              {t('fishNursery')}
            </button>
          )}
        </div>
      )}
      {stock.pondSlots.map((fish) => (
        <FarmPondSwimmer
          key={`${fish.slot}-${fish.placedAt}`}
          overlay={overlay}
          stock={stock}
          fish={fish}
          busy={busy}
        />
      ))}
    </div>
  )
}

export { FarmPondWater }
