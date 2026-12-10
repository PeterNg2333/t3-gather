import { useEffect, useState, type CSSProperties } from 'react'
import { observeViewActivity } from '@/shared/helpers/view-activity.helper.ts'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { POND_CATALOG, fishGrowMs } from '../model/pond.catalog.ts'
import { canScoopFish, projectProduction } from '../model/production-view.helper.ts'
import { farmCountdown } from '../model/locale.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const POND_POSITIONS = [
  { x: 25, y: 33 },
  { x: 58, y: 27 },
  { x: 39, y: 55 },
  { x: 73, y: 48 },
  { x: 21, y: 71 },
  { x: 62, y: 73 },
] as const

const FarmPondWater = ({ overlay, onStock }: { overlay: FarmOverlayModel; onStock(): void }) => {
  const { locale, t } = useFarmLocale()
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
          <p>
            {locale === 'tc'
              ? '放養魚苗，看看魚兒在池塘游動。'
              : 'Stock fry and watch your fish swim.'}
          </p>
          {overlay.own && (
            <button className="farm-button" type="button" onClick={onStock}>
              {t('fishNursery')}
            </button>
          )}
        </div>
      )}
      {stock.pondSlots.map((fish) => {
        const spec = POND_CATALOG[fish.fishId]
        const growMs = fishGrowMs(fish)
        const remaining = Math.max(0, fish.placedAt + growMs - overlay.now)
        const ready = remaining === 0
        const position = POND_POSITIONS[fish.slot]
        const full = overlay.own
          ? (stock.fish[fish.fishId] ?? 0) + spec.harvestQty - fish.stolenCount > 999
          : (overlay.myFarm?.production?.fish[fish.fishId] ?? 0) >= 999
        const scoop = canScoopFish(fish, overlay.myFarm?.seat, overlay.now)
        const reason = busy
          ? t('actionBusy')
          : !ready
            ? t('fishGrowing')
            : full
              ? t('inventoryFull')
              : !overlay.own && !scoop
                ? t('reserved')
                : ''
        const status = ready
          ? t('fishReady', { n: spec.harvestQty - fish.stolenCount })
          : farmCountdown(locale, remaining)
        return (
          <div
            key={`${fish.slot}-${fish.placedAt}`}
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
              aria-disabled={Boolean(reason)}
              title={reason || t('hintCollect')}
              onClick={() => {
                if (reason) return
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
      })}
    </div>
  )
}

export { FarmPondWater }
