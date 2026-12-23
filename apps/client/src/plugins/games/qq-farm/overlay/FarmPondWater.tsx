import { fishHarvestBlock } from './pond-trade.helper.ts'
import { useSyncExternalStore, type CSSProperties } from 'react'
import { observeViewActivity, readViewActivity } from '@/shared/helpers/view-activity.helper.ts'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { FISH_IDS, POND_CATALOG, fishGrowMs } from '../model/pond.catalog.ts'
import { canScoopFish, projectProduction } from '../model/production-view.helper.ts'
import { farmCountdown } from '../model/locale.helper.ts'
import type { PondFishSlot } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const subscribeViewActivity = (onStoreChange: () => void): (() => void) => {
  let initialized = false
  return observeViewActivity(() => {
    if (!initialized) {
      initialized = true
      return
    }
    onStoreChange()
  })
}

const isViewActive = (): boolean => readViewActivity() === 'active'
const serverViewActive = (): boolean => true

const PondSwimmers = ({ fish, now }: { fish: readonly PondFishSlot[]; now: number }) => {
  const active = useSyncExternalStore(subscribeViewActivity, isViewActive, serverViewActive)
  return (
    <i aria-hidden="true" className="farm-pond-school" data-moving={active}>
      {fish.map((item, index) => {
        const row = FISH_IDS.indexOf(item.fishId)
        return (
          <i
            className="farm-pond-swimmer"
            data-fish={item.fishId}
            key={item.slot + '-' + item.placedAt}
            data-state={now >= item.placedAt + fishGrowMs(item) ? 'ready' : 'growing'}
            style={
              {
                top:
                  (fish.length === 1
                    ? 50
                    : [28, 68, 46, 24, 74, 52, 34, 62, 40, 70, 30, 58][index % 12]) + '%',
                '--fish-duration': 12 + item.slot * 1.6 + 's',
                '--fish-delay': -2.6 - index * 5.25 + 's',
                ...(row < 10 ? { '--fish-row': (row * 100) / 9 + '%' } : {}),
              } as CSSProperties
            }
          >
            {row < 10 ? (
              <i />
            ) : (
              <img
                src={FARM_ASSET_URLS[`fish-${item.fishId}`]}
                alt=""
                className="farm-pond-swimmer-img"
              />
            )}
          </i>
        )
      })}
    </i>
  )
}

const FarmPondWater = ({ overlay, onStock }: { overlay: FarmOverlayModel; onStock(): void }) => {
  const { locale, t } = useFarmLocale()
  const stock = projectProduction(overlay.viewedFarm, overlay.now)
  const busy = overlay.snapshot.busy || !overlay.myFarm || !overlay.viewedFarm
  return (
    <>
      <div className="farm-pond-water" aria-label={t('fishingPond')}>
        {stock.pondSlots.length ? (
          <PondSwimmers fish={stock.pondSlots} now={overlay.now} />
        ) : (
          <div className="farm-pond-empty">
            <p>{t('pondEmptyHint')}</p>
            {overlay.own && (
              <button className="farm-button" type="button" onClick={onStock}>
                {t('fishNursery')}
              </button>
            )}
          </div>
        )}
      </div>
      <div className="farm-pond-catches">
        {FISH_IDS.map((id) => {
          const fish = stock.pondSlots.filter((item) => item.fishId === id)
          if (!fish.length) return null
          const times = fish.map((item) => item.placedAt + fishGrowMs(item) - overlay.now)
          const ready = fish.filter((_, i) => times[i] <= 0)
          const growing = times.filter((ms) => ms > 0)
          const catchCount = ready.reduce(
            (sum, item) => sum + POND_CATALOG[id].harvestQty - item.stolenCount,
            0,
          )
          const scoop = ready.find((item) => canScoopFish(item, overlay.myFarm?.seat, overlay.now))
          const full = overlay.own
            ? (stock.fish[id] ?? 0) + catchCount > 999
            : (overlay.myFarm?.production?.fish[id] ?? 0) >= 999
          const block = fishHarvestBlock(busy, ready.length > 0, full, !overlay.own && !scoop)
          const reason = block ? t(block) : ''
          const status = [
            catchCount ? t('fishReady', { n: catchCount }) : '',
            growing.length ? farmCountdown(locale, Math.min(...growing)) : '',
          ]
            .filter(Boolean)
            .join(' · ')
          return (
            <button
              key={id}
              type="button"
              className="farm-pond-fish"
              data-fish={id}
              aria-label={t(id) + ' ×' + fish.length + ' · ' + status}
              aria-disabled={Boolean(reason)}
              title={reason || t(overlay.own ? 'harvestFish' : 'scoopFish')}
              onClick={() => {
                if (reason) return
                if (overlay.own) overlay.dispatch({ type: 'harvest-fish', fishId: id })
                else if (scoop)
                  overlay.dispatch({
                    type: 'steal-fish',
                    ownerId: overlay.snapshot.ownerId,
                    slot: scoop.slot,
                  })
              }}
            >
              <img src={FARM_ASSET_URLS[`fish-${id}`]} alt="" />
              <span>
                <strong>
                  {t(id)} ×{fish.length}
                </strong>
                <small className="farm-pond-fish-status">{status}</small>
              </span>
              {ready.length > 0 && <b>{reason || t(overlay.own ? 'harvestFish' : 'scoopFish')}</b>}
            </button>
          )
        })}
      </div>
    </>
  )
}
export { FarmPondWater, PondSwimmers }
