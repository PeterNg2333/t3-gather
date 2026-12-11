import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { FISH_IDS, POND_CATALOG, POND_UPGRADES } from '../model/pond.catalog.ts'
import { farmCountdown } from '../model/locale.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { FishId } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { FarmPurchaseConfirm } from './FarmPurchaseConfirm.tsx'
import { useFarmLocale } from './locale.context.ts'
import { fryStockBlock, pondSlotOpen, pondTradeBlock, type PondTrade } from './pond-trade.helper.ts'

interface PondPanelProps {
  overlay: FarmOverlayModel
  stock: ReadyProduction
}

const FarmFryOffer = ({
  overlay,
  stock,
  id,
  selected,
  onTrade,
}: PondPanelProps & { id: FishId; selected: number | null; onTrade(trade: PondTrade): void }) => {
  const { locale, t } = useFarmLocale()
  const spec = POND_CATALOG[id]
  const blocked = fryStockBlock(overlay, stock, id, selected)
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
          if (!blocked && selected !== null) onTrade({ kind: 'buy', id, slot: selected })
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
  selected,
  onSelect,
  onTrade,
}: PondPanelProps & {
  selected: number | null
  onSelect(slot: number): void
  onTrade(trade: PondTrade): void
}) => {
  const { t } = useFarmLocale()
  const capacity = stock.pondLevel * 2
  const full = stock.pondSlots.length >= capacity
  return (
    <section className="farm-fish-nursery" aria-label={t('fishNursery')}>
      <p className="farm-pond-selection" role="status">
        {full
          ? t('pondFull')
          : pondSlotOpen(stock, selected)
            ? t('selectedPondSlot', { n: selected + 1 })
            : t('choosePondSlot')}
      </p>
      <div className="farm-pond-slot-picker">
        {Array.from({ length: 6 }, (_, slot) => {
          const open = pondSlotOpen(stock, slot)
          return (
            <button
              key={slot}
              type="button"
              aria-pressed={selected === slot}
              disabled={!open}
              onClick={() => onSelect(slot)}
            >
              {t('pondSlot', { n: slot + 1 })} ·{' '}
              {t(slot >= capacity ? 'locked' : open ? 'empty' : 'pondSlotOccupied')}
            </button>
          )
        })}
      </div>
      <div className="farm-fish-catalog">
        {FISH_IDS.map((id) => (
          <FarmFryOffer
            key={id}
            overlay={overlay}
            stock={stock}
            id={id}
            selected={selected}
            onTrade={onTrade}
          />
        ))}
      </div>
    </section>
  )
}

const FarmFishStorage = ({
  overlay,
  stock,
  busy,
  onTrade,
}: PondPanelProps & { busy: boolean; onTrade(trade: PondTrade): void }) => {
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
                title={t(busy ? 'actionBusy' : held === 0 ? 'noFishStock' : 'sellFishStock')}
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
  const reason = !upgrade
    ? ''
    : busy
      ? t('actionBusy')
      : (farm?.level ?? 1) < upgrade.level
        ? t('requiresFarmLevel', { n: upgrade.level })
        : (farm?.coins ?? 0) < upgrade.cost
          ? t('notEnoughCoins')
          : ''
  return (
    <section className="farm-pond-upgrade">
      <h3>{t('upgradePond')}</h3>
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
        <p>{t('pondCapacity', { level: stock.pondLevel, slots: stock.pondLevel * 2 })}</p>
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
      quantityLimit={trade.kind === 'sell' ? (stock.fish[trade.id] ?? 0) : 1}
      disabled={Boolean(reason) || !overlay.own}
      reason={reason}
      onCancel={() => onDone(false)}
      onConfirm={(quantity) => {
        if (reason || !overlay.own) return
        overlay.dispatch(
          trade.kind === 'buy'
            ? { type: 'plant-fry', slot: trade.slot, fishId: trade.id }
            : { type: 'sell-fish', fishId: trade.id, quantity },
        )
        onDone(trade.kind === 'buy')
      }}
    >
      {trade.kind === 'buy' && (
        <p>
          {t('selectedPondSlot', { n: trade.slot + 1 })} · {farmCountdown(locale, spec.growMs)}
        </p>
      )}
    </FarmPurchaseConfirm>
  )
}

export { FarmFishNursery, FarmFishStorage, FarmPondUpgrade, FarmPondTrade }
