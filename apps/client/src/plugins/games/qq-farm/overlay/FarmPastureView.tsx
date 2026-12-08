import { useState } from 'react'
import pastureUrl from '@/plugins/games/qq-farm/assets/pasture-scene.webp?url'
import { FARM_ASSET_URLS } from '@/plugins/games/qq-farm/assets.manifest.ts'
import {
  ANIMALS,
  PRODUCTION_LIMITS,
  productionOf,
} from '@/plugins/games/qq-farm/model/production.catalog.ts'
import { farmCountdown } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'
import { FarmProductionContext } from './FarmProductionContext.tsx'

const FarmPastureView = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { viewedFarm, own, now, snapshot, dispatch, open } = overlay
  const { locale, t } = useFarmLocale()
  const [selected, select] = useState<'cow' | 'cat' | 'milk' | null>(null)
  const stock = productionOf(viewedFarm)
  const level = viewedFarm?.level ?? 1
  const coins = viewedFarm?.coins ?? 0
  const fed = stock.fedUntil > now
  const ready =
    stock.milkReadyAt > 0 && stock.milkReadyAt <= now && stock.milkReadyAt <= stock.fedUntil
  const storageFull = stock.milk >= PRODUCTION_LIMITS.stock
  const cowStatus = !stock.cow
    ? level < ANIMALS.cow.level
      ? t('unlockAtLevel', { n: ANIMALS.cow.level })
      : t('readyToAdopt')
    : storageFull
      ? t('milkStorageFullHint')
      : ready
        ? t('milkReady')
        : fed
          ? t('nextMilk', { time: farmCountdown(locale, stock.milkReadyAt - now) })
          : t('cowNeedsFeed')
  const petReadyAt = stock.catPettedAt + PRODUCTION_LIMITS.petCooldownMs
  const petReady = !stock.catPettedAt || now >= petReadyAt
  return (
    <div
      className="farm-production-world"
      aria-label={t('pastureAnimalArea')}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) select(null)
      }}
    >
      <img className="farm-production-background" src={pastureUrl} alt="" />
      <button
        type="button"
        className="farm-world-object farm-world-cow"
        aria-label={t('dairyCow')}
        data-owned={stock.cow}
        onClick={() => select('cow')}
      >
        <span className="farm-animal-bubble">{cowStatus}</span>
        <img src={FARM_ASSET_URLS['actor-cow']} alt="" />
        <strong>{t('dairyCow')}</strong>
      </button>
      <button
        type="button"
        className="farm-world-object farm-world-cat"
        aria-label={t('farmCat')}
        data-owned={stock.cat}
        onClick={() => select('cat')}
      >
        <span className="farm-animal-bubble">
          {!stock.cat
            ? level < ANIMALS.cat.level
              ? t('unlockAtLevel', { n: ANIMALS.cat.level })
              : t('readyToAdopt')
            : petReady
              ? t('catHello')
              : t('nextPet', { time: farmCountdown(locale, petReadyAt - now) })}
        </span>
        <img src={FARM_ASSET_URLS['actor-cat']} alt="" />
        <strong>{t('farmCat')}</strong>
      </button>
      <button
        type="button"
        className="farm-world-store"
        aria-label={t('milkStorage')}
        onClick={() => select('milk')}
      >
        {t('milkCount', { n: stock.milk })}
      </button>
      {selected && (
        <FarmProductionContext
          key={selected}
          overlay={overlay}
          title={t(selected === 'cow' ? 'cowCare' : selected === 'cat' ? 'catCare' : 'milkStorage')}
          point={selected === 'cat' ? { x: 930, y: 400 } : { x: 350, y: 400 }}
          onClose={() => select(null)}
        >
          {selected === 'cow' && (
            <article className="farm-production-card" aria-label={t('cowCare')}>
              <p className="farm-production-status" role="status">
                {cowStatus}
              </p>
              {stock.cow && fed && (
                <div className="farm-feed-meter">
                  <progress
                    aria-label={t('cowFeedRemaining')}
                    max={PRODUCTION_LIMITS.feedDurationMs}
                    value={stock.fedUntil - now}
                  />
                  <span>
                    {t('feedLeft', { time: farmCountdown(locale, stock.fedUntil - now) })}
                  </span>
                </div>
              )}
              {own &&
                (!stock.cow ? (
                  <button
                    className="farm-production-button"
                    type="button"
                    disabled={
                      snapshot.busy || level < ANIMALS.cow.level || coins < ANIMALS.cow.cost
                    }
                    onClick={() => dispatch({ type: 'adopt-animal', animal: 'cow' })}
                    aria-label={t('adoptCow')}
                  >
                    {t('coinAction', { action: t('adoptCow'), n: ANIMALS.cow.cost })}
                  </button>
                ) : (
                  <button
                    className="farm-production-button"
                    type="button"
                    disabled={
                      snapshot.busy ||
                      (!ready && (fed || coins < PRODUCTION_LIMITS.feedCost)) ||
                      storageFull
                    }
                    onClick={() => dispatch({ type: ready ? 'collect-milk' : 'feed-cow' })}
                    aria-label={t(
                      storageFull ? 'milkStorageFull' : ready ? 'collectMilk' : 'feedCow',
                    )}
                  >
                    {storageFull
                      ? t('milkStorageFull')
                      : ready
                        ? t('collectMilk')
                        : fed
                          ? t('cowFed')
                          : t('coinAction', {
                              action: t('feedCow'),
                              n: PRODUCTION_LIMITS.feedCost,
                            })}
                  </button>
                ))}
              {!stock.cow && level < ANIMALS.cow.level && (
                <small>{t('reachLevelCrops', { n: ANIMALS.cow.level })}</small>
              )}
            </article>
          )}
          {selected === 'cat' && (
            <article className="farm-production-card" aria-label={t('catCare')}>
              <p className="farm-production-status" role="status">
                {!stock.cat
                  ? t('catCompanion')
                  : petReady
                    ? t('catAffection')
                    : t('nextPet', { time: farmCountdown(locale, petReadyAt - now) })}
              </p>
              {own &&
                (!stock.cat ? (
                  <button
                    className="farm-production-button"
                    type="button"
                    disabled={
                      snapshot.busy || level < ANIMALS.cat.level || coins < ANIMALS.cat.cost
                    }
                    onClick={() => dispatch({ type: 'adopt-animal', animal: 'cat' })}
                    aria-label={t('adoptCat')}
                  >
                    {t('coinAction', { action: t('adoptCat'), n: ANIMALS.cat.cost })}
                  </button>
                ) : (
                  <button
                    className="farm-production-button"
                    type="button"
                    disabled={snapshot.busy || !petReady}
                    onClick={() => dispatch({ type: 'pet-cat' })}
                    aria-label={t('petCat')}
                  >
                    {t('petCat')} ♥
                  </button>
                ))}
            </article>
          )}
          {selected === 'milk' && (
            <article className="farm-milk-store" aria-label={t('milkStorage')}>
              <div>
                <strong>{t('milkCount', { n: stock.milk })}</strong>
                <small>{t('milkUseHint')}</small>
              </div>
              {own && (
                <div className="farm-production-actions-row">
                  <button
                    className="farm-production-button secondary"
                    type="button"
                    onClick={() => open('workshop')}
                    aria-label={t('openWorkshop')}
                  >
                    {t('toWorkshop')}
                  </button>
                  <button
                    className="farm-production-button secondary"
                    type="button"
                    disabled={snapshot.busy || stock.milk === 0}
                    onClick={() => dispatch({ type: 'sell-product', productId: 'milk' })}
                    aria-label={t('sellMilk')}
                  >
                    {t('coinAction', {
                      action: t('sellMilk'),
                      n: stock.milk * PRODUCTION_LIMITS.milkPrice,
                    })}
                  </button>
                </div>
              )}
            </article>
          )}
        </FarmProductionContext>
      )}
    </div>
  )
}

export { FarmPastureView }
