import { WORKSHOP_RECIPES, RECIPE_IDS } from '../model/workshop.catalog.ts'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { POND_CATALOG, POND_UPGRADES } from '../model/pond.catalog.ts'
import { farmCountdown } from '../model/locale.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { FishId } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { FarmPurchaseConfirm } from './FarmPurchaseConfirm.tsx'
import { useFarmLocale } from './locale.context.ts'
import { fryStockBlock, pondTradeBlock, type PondTrade } from './pond-trade.helper.ts'

interface PondPanelProps {
  overlay: FarmOverlayModel
  stock: ReadyProduction
}

const FarmFryOffer = ({
  overlay,
  stock,
  id,
  onTrade,
}: PondPanelProps & { id: FishId; onTrade(trade: PondTrade): void }) => {
  const { locale, t } = useFarmLocale()
  const spec = POND_CATALOG[id]
  const blocked = fryStockBlock(overlay, stock, id)
  const reason = blocked ? t(blocked, { n: spec.level }) : ''
  return (
    <article className="farm-fry-offer" data-fish={id}>
      <button
        type="button"
        className="farm-fish-offer"
        aria-label={t('stockFryFor', { name: t(id) })}
        aria-disabled={Boolean(reason)}
        title={reason || t('stockFryFor', { name: t(id) })}
        onClick={() => {
          if (!blocked) onTrade({ kind: 'buy', id })
        }}
      >
        <img src={FARM_ASSET_URLS[`fish-${id}`]} alt="" />
        <strong>{t(id)}</strong>
        <span>{spec.fryCost.toLocaleString()} 🪙</span>
        <span className="farm-fish-offer-data">
          <span>{t('requiresFarmLevel', { n: spec.level })}</span>
          <span>
            {t('fryCost', { coins: spec.fryCost, time: farmCountdown(locale, spec.growMs) })}
          </span>
          <span>{t('fishReturn', { quantity: spec.harvestQty, coins: spec.sellPrice })}</span>
          {reason && <span>{reason}</span>}
        </span>
      </button>
    </article>
  )
}

const FarmFishNursery = ({
  overlay,
  stock,
  fishList,
  onTrade,
}: PondPanelProps & { fishList: FishId[]; onTrade(trade: PondTrade): void }) => {
  const { t } = useFarmLocale()
  const free = stock.pondLevel * 2 - stock.pondSlots.length
  return (
    <section className="farm-fish-nursery" aria-label={t('fishNursery')}>
      <p role="status">{free ? t('pondFree', { n: free }) : t('pondFull')}</p>
      <div className="farm-fish-catalog">
        {fishList.map((id) => (
          <FarmFryOffer key={id} overlay={overlay} stock={stock} id={id} onTrade={onTrade} />
        ))}
      </div>
    </section>
  )
}

const sellFishTitleKey = (busy: boolean, held: number) => {
  if (busy) return 'actionBusy' as const
  if (held === 0) return 'noFishStock' as const
  return 'sellFishStock' as const
}

const pondUpgradeReason = (
  upgrade: (typeof POND_UPGRADES)[number] | undefined,
  busy: boolean,
  farm: FarmOverlayModel['viewedFarm'],
  t: ReturnType<typeof useFarmLocale>['t'],
): string => {
  if (!upgrade) return ''
  if (busy) return t('actionBusy')
  if ((farm?.level ?? 1) < upgrade.level) return t('requiresFarmLevel', { n: upgrade.level })
  if ((farm?.coins ?? 0) < upgrade.cost) return t('notEnoughCoins')
  return ''
}

const FarmFishStorage = ({
  overlay,
  stock,
  busy,
  fishList,
  onTrade,
}: PondPanelProps & { busy: boolean; fishList: FishId[]; onTrade(trade: PondTrade): void }) => {
  const { t } = useFarmLocale()
  return (
    <section aria-label={t('fishStorage')}>
      {fishList.map((id) => {
        const held = stock.fish[id] ?? 0
        const recipes = RECIPE_IDS.filter((k) =>
          WORKSHOP_RECIPES[k].ingredients.some((item) => item.kind === 'fish' && item.id === id),
        )

        return (
          <article className="farm-catalog-row farm-fish-stock" key={id} data-fish={id}>
            <img src={FARM_ASSET_URLS[`fish-${id}`]} alt="" />
            <div>
              <strong>{t(id)}</strong>
              <small>{t('stockHeld', { n: held })}</small>
              <small>{t('fishSellValue', { n: POND_CATALOG[id].sellPrice })}</small>
              {recipes.length > 0 && (
                <small>{t('fishProcess', { name: recipes.map((k) => t(k)).join(' · ') })}</small>
              )}
            </div>
            {overlay.own && (
              <button
                className="farm-button secondary"
                type="button"
                disabled={busy || held === 0}
                title={t(sellFishTitleKey(busy, held))}
                onClick={() => onTrade({ kind: 'sell', id })}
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

const FarmPondUpgrade = ({ overlay, stock, busy }: PondPanelProps & { busy: boolean }) => {
  const { t } = useFarmLocale()
  const farm = overlay.viewedFarm
  const upgrade = POND_UPGRADES[stock.pondLevel]
  const reason = pondUpgradeReason(upgrade, busy, farm, t)
  return (
    <section className="farm-pond-upgrade">
      <h3>
        {upgrade
          ? t('pondUpgradeCount', { from: stock.pondLevel * 2, to: upgrade.slots })
          : t('maximumTier')}
      </h3>
      <p>{t('pondUpgradeHint')}</p>
      {upgrade ? (
        <>
          <p>{t('farmLevelCost', { level: upgrade.level, n: upgrade.cost })}</p>
          <button
            type="button"
            className="farm-button"
            disabled={Boolean(reason)}
            title={reason || t('hintUpgrade')}
            onClick={() => overlay.dispatch({ type: 'upgrade-pond' })}
          >
            {t('upgradePond')}
          </button>
        </>
      ) : (
        <p>
          {t('pondCapacity', {
            level: stock.pondLevel,
            slots: stock.pondLevel * 2,
            count: stock.pondSlots.length,
          })}
        </p>
      )}
    </section>
  )
}

const FarmPondTrade = ({
  overlay,
  stock,
  trade,
  onDone,
}: PondPanelProps & { trade: PondTrade; onDone(stocked: boolean): void }) => {
  const { locale, t } = useFarmLocale()
  const spec = POND_CATALOG[trade.id]
  const free = stock.pondLevel * 2 - stock.pondSlots.length
  const blocked = pondTradeBlock(overlay, stock, trade)
  const reason = blocked ? t(blocked, { n: spec.level }) : ''
  return (
    <FarmPurchaseConfirm
      name={t(trade.id)}
      imageUrl={FARM_ASSET_URLS[`fish-${trade.id}`]}
      kind={trade.kind}
      offers={[
        {
          currency: 'coins',
          unitPrice: trade.kind === 'buy' ? spec.fryCost : spec.sellPrice,
          balance: overlay.viewedFarm?.coins ?? 0,
        },
      ]}
      quantityLimit={trade.kind === 'sell' ? (stock.fish[trade.id] ?? 0) : free}
      disabled={Boolean(reason) || !overlay.own}
      reason={reason}
      onCancel={() => onDone(false)}
      onConfirm={(quantity) => {
        if (reason || !overlay.own) return
        overlay.dispatch(
          trade.kind === 'buy'
            ? { type: 'plant-fry', quantity, fishId: trade.id }
            : { type: 'sell-fish', fishId: trade.id, quantity },
        )
        onDone(trade.kind === 'buy')
      }}
    >
      {trade.kind === 'buy' && (
        <p>
          {t('pondFree', { n: free })} · {farmCountdown(locale, spec.growMs)}
        </p>
      )}
    </FarmPurchaseConfirm>
  )
}

export { FarmFishNursery, FarmFishStorage, FarmPondUpgrade, FarmPondTrade }
