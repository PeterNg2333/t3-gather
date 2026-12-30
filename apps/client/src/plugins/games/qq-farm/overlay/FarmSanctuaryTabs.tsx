import {
  RELIC_RARITY_TEXT_KEYS,
  RELIC_TEXT_KEYS,
  WISH_TEXT_KEYS,
} from '../model/locale-keys.catalog.ts'
import { farmCountdown, type FarmLocale, type FarmTextKey } from '../model/locale.helper.ts'
import {
  RELIC_CATALOG,
  RELIC_IDS,
  SANCTUARY_LIMITS,
  WISH_ITEM_CATALOG,
  WISH_ITEM_IDS,
} from '../model/sanctuary.catalog.ts'
import {
  apiaryStatus,
  canBlessWishingTree,
  crystalResonance,
  effectiveWishingTree,
  readSanctuaryState,
  wishRewardQuantity,
  wishStatus,
  type ApiaryStatusSummary,
} from '../model/sanctuary.helper.ts'
import { hasSeat } from '../model/seat.helper.ts'
import type { RelicId } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

type TranslateFn = (key: FarmTextKey, values?: Record<string, string | number>) => string

const wishCountdownLabel = (
  status: { claimed: boolean; ready: boolean; remainingMs: number },
  locale: FarmLocale,
  t: TranslateFn,
): string => {
  if (status.claimed) return t('wishClaimedToday')
  if (status.ready) return t('wishingTreeReadyNow')
  return t('wishingTreeReadyIn', { time: farmCountdown(locale, status.remainingMs) })
}

const apiaryUpgradeLabel = (status: ApiaryStatusSummary, t: TranslateFn): string => {
  if (!status.nextLevelSpec) return t('apiaryMaxed')
  if (status.level === 0) {
    return t('buildApiary', { cost: status.nextLevelSpec.cost.toLocaleString() })
  }
  return t('upgradeApiary', {
    level: status.nextLevelSpec.level,
    cost: status.nextLevelSpec.cost.toLocaleString(),
  })
}

const WishingTreeTabPanel = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { locale, t } = useFarmLocale()
  const target = overlay.viewedFarm
  const status = wishStatus(readSanctuaryState(target).wishingTree, overlay.now)
  const visitorTree = effectiveWishingTree(
    readSanctuaryState(overlay.myFarm).wishingTree,
    overlay.now,
  )
  const canBless = canBlessWishingTree(target, overlay.myFarm, overlay.now)
  const alreadyBlessed =
    overlay.myFarm !== undefined && hasSeat(status.blessedBySeats, overlay.myFarm.seat)
  return (
    <div className="farm-sanctuary-section">
      <p className="farm-muted">
        {t(overlay.own ? 'wishingTreeIntro' : 'wishingTreeVisitorIntro')}
      </p>
      {!overlay.own && (
        <span className="farm-chip">
          {t('wishBlessQuota', {
            used: visitorTree.dailyBlessGivenCount,
            max: SANCTUARY_LIMITS.maxDailyWishBlessGiven,
          })}
        </span>
      )}
      {status.wishId ? (
        <article className="farm-card farm-sanctuary-hero" data-wish={status.wishId}>
          <strong>
            {WISH_ITEM_CATALOG[status.wishId].icon}{' '}
            {t('wishingTreeActive', {
              wish: t(WISH_TEXT_KEYS[status.wishId].title),
              qty: wishRewardQuantity(status.wishId, status.blessCount),
            })}
          </strong>
          <p className="farm-muted">
            {t('wishingTreeBlessings', {
              count: status.blessCount,
              max: SANCTUARY_LIMITS.maxWishBlessings,
            })}{' '}
            · {wishCountdownLabel(status, locale, t)}
          </p>
          {overlay.own ? (
            <button
              type="button"
              className="farm-button"
              disabled={overlay.snapshot.busy || !status.ready || status.claimed}
              onClick={() => overlay.dispatch({ type: 'claim-wish' })}
            >
              {t(status.claimed ? 'wishClaimedToday' : 'claimWish')}
            </button>
          ) : (
            <button
              type="button"
              className="farm-button"
              disabled={overlay.snapshot.busy || !target || !canBless}
              onClick={() =>
                target && overlay.dispatch({ type: 'bless-wishing-tree', ownerId: target.uid })
              }
            >
              {t(alreadyBlessed ? 'alreadyBlessedTree' : 'blessWishingTree')}
            </button>
          )}
        </article>
      ) : (
        <div className="farm-sanctuary-section">
          <p className="farm-card farm-muted">{t('wishingTreeNoWish')}</p>
          {overlay.own && (
            <>
              <p className="farm-section-title">{t('wishingTreePickWish')}</p>
              <div className="farm-sanctuary-list">
                {WISH_ITEM_IDS.map((wishId) => {
                  const spec = WISH_ITEM_CATALOG[wishId]
                  const keys = WISH_TEXT_KEYS[wishId]
                  return (
                    <article
                      className="farm-card farm-sanctuary-row"
                      key={wishId}
                      data-wish-option={wishId}
                    >
                      <div>
                        <strong>
                          {spec.icon} {t(keys.title)}
                        </strong>
                        <p className="farm-muted">{t(keys.desc)}</p>
                      </div>
                      <button
                        type="button"
                        className="farm-button"
                        disabled={overlay.snapshot.busy || !overlay.myFarm}
                        onClick={() => overlay.dispatch({ type: 'set-wish', wishId })}
                      >
                        {t('makeWish')}
                      </button>
                    </article>
                  )
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

const GalleryTabPanel = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  const target = overlay.viewedFarm
  const { gallery } = readSanctuaryState(target)
  const resonance = crystalResonance(target)
  const showcaseSet = new Set(gallery.showcase)
  const nextSlot =
    gallery.showcase.length < SANCTUARY_LIMITS.maxShowcaseSlots ? gallery.showcase.length : 0

  const placeRelic = (relicId: RelicId) =>
    overlay.dispatch({ type: 'set-relic-showcase', slot: nextSlot, relicId })

  return (
    <div className="farm-sanctuary-section">
      <p className="farm-muted">
        {overlay.own
          ? t('galleryIntro')
          : t('galleryVisitorIntro', { name: target?.displayName ?? '' })}
      </p>
      <article className="farm-card farm-resonance-hero">
        <strong>
          ✨{' '}
          {t('resonanceSummary', {
            score: resonance.score,
            max: resonance.maxScore,
            collected: resonance.collectedCount,
            total: resonance.totalCount,
          })}
        </strong>
        <p className="farm-muted">
          {t('resonanceBonuses', {
            xp: Math.round(resonance.xpBonus * 100),
            yield: Math.round(resonance.yieldBonus * 100),
            mut: Math.round(resonance.mutationBonus * 100),
          })}
        </p>
      </article>
      <p className="farm-section-title">
        {t('showcasePedestals', {
          count: gallery.showcase.length,
          max: SANCTUARY_LIMITS.maxShowcaseSlots,
        })}
      </p>
      <div className="farm-pedestal-grid">
        {Array.from({ length: SANCTUARY_LIMITS.maxShowcaseSlots }, (_, slot) => {
          const relicId = gallery.showcase[slot]
          const record = relicId ? gallery.relics[relicId] : undefined
          const spec = relicId ? RELIC_CATALOG[relicId] : undefined
          return (
            <div
              className="farm-card farm-pedestal-slot"
              key={slot}
              data-pedestal={slot}
              data-rarity={spec?.rarity ?? 'empty'}
            >
              {relicId && spec && record ? (
                <>
                  <strong>
                    {spec.icon} {t(RELIC_TEXT_KEYS[relicId])}
                  </strong>
                  <small>
                    {t(RELIC_RARITY_TEXT_KEYS[spec.rarity])} ·{' '}
                    {t('relicStars', { stars: record.stars })}
                  </small>
                  {overlay.own && (
                    <button
                      type="button"
                      className="farm-button secondary"
                      disabled={overlay.snapshot.busy}
                      onClick={() =>
                        overlay.dispatch({ type: 'set-relic-showcase', slot, relicId: null })
                      }
                    >
                      {t('removeFromPedestal')}
                    </button>
                  )}
                </>
              ) : (
                <small className="farm-muted">{t('emptyPedestal')}</small>
              )}
            </div>
          )
        })}
      </div>
      <p className="farm-section-title">{t('relicCollection')}</p>
      <div className="farm-sanctuary-list">
        {RELIC_IDS.map((relicId) => {
          const spec = RELIC_CATALOG[relicId]
          const record = gallery.relics[relicId]
          const displayed = showcaseSet.has(relicId)
          return (
            <article
              className="farm-card farm-sanctuary-row"
              key={relicId}
              data-relic={relicId}
              data-rarity={spec.rarity}
            >
              <div>
                <strong>
                  {record ? spec.icon : '❔'} {t(RELIC_TEXT_KEYS[relicId])}
                </strong>
                <p className="farm-muted">
                  {t(RELIC_RARITY_TEXT_KEYS[spec.rarity])} ·{' '}
                  {record
                    ? `${t('relicStars', { stars: record.stars })} · ${t('relicDuplicates', { n: record.duplicates })}`
                    : t('relicUndiscovered')}
                </p>
              </div>
              {overlay.own && record && (
                <button
                  type="button"
                  className={displayed ? 'farm-button secondary' : 'farm-button'}
                  disabled={overlay.snapshot.busy || displayed}
                  onClick={() => placeRelic(relicId)}
                >
                  {t(displayed ? 'onPedestal' : 'placeOnPedestal')}
                </button>
              )}
            </article>
          )
        })}
      </div>
    </div>
  )
}

const ApiaryStorageList = ({
  status,
  overlay,
}: {
  status: ApiaryStatusSummary
  overlay: FarmOverlayModel
}) => {
  const { t } = useFarmLocale()
  return (
    <div className="farm-sanctuary-list">
      <article className="farm-card farm-sanctuary-row">
        <div>
          <strong>🍯 {t('apiaryStockLine', { name: t('honeyLabel'), count: status.honey })}</strong>
          <p className="farm-muted">{t('honeyExpeditionHint')}</p>
        </div>
        <button
          type="button"
          className="farm-button secondary"
          disabled={overlay.snapshot.busy || status.honey <= 0}
          onClick={() => overlay.dispatch({ type: 'sell-apiary-goods', item: 'honey' })}
        >
          {t('sellAllHoney', {
            coins: (status.honey * SANCTUARY_LIMITS.honeySellPrice).toLocaleString(),
          })}
        </button>
      </article>
      <article className="farm-card farm-sanctuary-row">
        <div>
          <strong>
            👑 {t('apiaryStockLine', { name: t('royalJellyLabel'), count: status.royalJelly })}
          </strong>
        </div>
        <div className="farm-sanctuary-actions">
          <button
            type="button"
            className="farm-button"
            disabled={overlay.snapshot.busy || status.royalJelly <= 0}
            onClick={() => overlay.dispatch({ type: 'use-royal-jelly' })}
          >
            {t('useRoyalJelly')}
          </button>
          <button
            type="button"
            className="farm-button secondary"
            disabled={overlay.snapshot.busy || status.royalJelly <= 0}
            onClick={() => overlay.dispatch({ type: 'sell-apiary-goods', item: 'royal-jelly' })}
          >
            {t('sellAllHoney', {
              coins: (status.royalJelly * SANCTUARY_LIMITS.royalJellySellPrice).toLocaleString(),
            })}
          </button>
        </div>
      </article>
    </div>
  )
}

const ApiaryTabPanel = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { locale, t } = useFarmLocale()
  const farm = overlay.myFarm
  const status = apiaryStatus(farm, overlay.now)
  const nextSpec = status.nextLevelSpec
  const canUpgrade =
    farm !== undefined &&
    nextSpec !== null &&
    farm.level >= nextSpec.unlockLevel &&
    farm.coins >= nextSpec.cost
  return (
    <div className="farm-sanctuary-section">
      <p className="farm-muted">{t('apiaryIntro')}</p>
      <article className="farm-card farm-sanctuary-hero" data-apiary-level={status.level}>
        <strong>🐝 {t('apiaryLevel', { level: status.level, max: status.maxLevel })}</strong>
        {status.level === 0 ? (
          <p className="farm-muted">{t('apiaryUnbuilt')}</p>
        ) : (
          <>
            <p className="farm-muted">
              {t('apiaryFlowerBoost', {
                flowers: status.activeFlowers,
                speed: status.speedBoostPercent,
                jelly: Math.round(status.royalJellyChance * 100),
              })}
            </p>
            <p className="farm-muted">
              {t('apiaryYieldPreview', { honey: status.expectedHoney })} ·{' '}
              {status.ready
                ? t('apiaryReadyNow')
                : t('apiaryNextHarvest', { time: farmCountdown(locale, status.remainingMs) })}
            </p>
          </>
        )}
        <div className="farm-sanctuary-actions">
          {status.level > 0 && (
            <button
              type="button"
              className="farm-button"
              disabled={overlay.snapshot.busy || !status.ready}
              onClick={() => overlay.dispatch({ type: 'collect-apiary' })}
            >
              {t('collectApiary')}
            </button>
          )}
          <button
            type="button"
            className="farm-button secondary"
            disabled={overlay.snapshot.busy || !canUpgrade}
            onClick={() => overlay.dispatch({ type: 'upgrade-apiary' })}
          >
            {apiaryUpgradeLabel(status, t)}
          </button>
        </div>
      </article>
      <ApiaryStorageList status={status} overlay={overlay} />
    </div>
  )
}

export { ApiaryTabPanel, GalleryTabPanel, WishingTreeTabPanel }
