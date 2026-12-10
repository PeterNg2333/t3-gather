import { useState } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { FISH_IDS, POND_CATALOG, POND_UPGRADES } from '../model/pond.catalog.ts'
import { projectProduction } from '../model/production-view.helper.ts'
import { farmCountdown } from '../model/locale.helper.ts'
import type { FishId } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'
import { FarmModal } from './FarmModal.tsx'
import { FarmPondWater } from './FarmPondWater.tsx'
import { FarmPurchaseConfirm } from './FarmPurchaseConfirm.tsx'

type PondTab = 'pond' | 'nursery' | 'storage' | 'upgrade'
type PendingTrade = { kind: 'buy'; id: FishId; slot: number } | { kind: 'sell'; id: FishId }

const FarmPondContents = ({
  overlay,
  initialTab = 'pond',
}: {
  overlay: FarmOverlayModel
  initialTab?: PondTab
}) => {
  const { locale, t } = useFarmLocale()
  const [selected, select] = useState<number | null>(null)
  const [tab, setTab] = useState<PondTab>(initialTab)
  const [pending, setPending] = useState<PendingTrade | null>(null)
  const stock = projectProduction(overlay.viewedFarm, overlay.now)
  const farm = overlay.viewedFarm
  const busy = overlay.snapshot.busy || !farm || !overlay.myFarm
  const upgrade = POND_UPGRADES[stock.pondLevel]
  const capacity = stock.pondLevel * 2
  const fullPond = stock.pondSlots.length >= capacity
  const available = (slot: number | null) =>
    slot !== null && slot < capacity && !stock.pondSlots.some((fish) => fish.slot === slot)
  const buyReason = (id: FishId, slot: number | null) =>
    busy
      ? t('actionBusy')
      : (farm?.level ?? 1) < POND_CATALOG[id].level
        ? t('requiresFarmLevel', { n: POND_CATALOG[id].level })
        : fullPond
          ? t('pondFull')
          : !available(slot)
            ? t('choosePondSlot')
            : (farm?.coins ?? 0) < POND_CATALOG[id].fryCost
              ? t('notEnoughCoins')
              : ''
  const changeTab = (next: PondTab) => {
    setPending(null)
    setTab(next)
  }
  if (pending) {
    const spec = POND_CATALOG[pending.id]
    const held = stock.fish[pending.id] ?? 0
    const reason =
      pending.kind === 'buy'
        ? buyReason(pending.id, pending.slot)
        : busy
          ? t('actionBusy')
          : held === 0
            ? t('noFishStock')
            : ''
    return (
      <FarmPurchaseConfirm
        name={t(pending.id)}
        imageUrl={FARM_ASSET_URLS[`fish-${pending.id}`]}
        kind={pending.kind}
        offers={[
          {
            currency: 'coins',
            unitPrice: pending.kind === 'buy' ? spec.fryCost : spec.sellPrice,
            balance: farm?.coins ?? 0,
          },
        ]}
        quantityLimit={pending.kind === 'sell' ? held : 1}
        disabled={Boolean(reason) || !overlay.own}
        reason={reason}
        onCancel={() => setPending(null)}
        onConfirm={(quantity) => {
          if (reason || !overlay.own) return
          overlay.dispatch(
            pending.kind === 'buy'
              ? { type: 'plant-fry', slot: pending.slot, fishId: pending.id }
              : { type: 'sell-fish', fishId: pending.id, quantity },
          )
          setPending(null)
          if (pending.kind === 'buy') setTab('pond')
        }}
      >
        {pending.kind === 'buy' && (
          <p>
            {t('selectedPondSlot', { n: pending.slot + 1 })} · {farmCountdown(locale, spec.growMs)}
          </p>
        )}
      </FarmPurchaseConfirm>
    )
  }
  const tabs: { id: PondTab; label: string }[] = [
    { id: 'pond', label: t('pond') },
    ...(overlay.own ? [{ id: 'nursery' as const, label: t('fishNursery') }] : []),
    { id: 'storage', label: t('fishStorage') },
    ...(overlay.own ? [{ id: 'upgrade' as const, label: t('upgradePond') }] : []),
  ]
  return (
    <div className="farm-pond-content">
      <div className="farm-tabs" role="group" aria-label={t('pondActions')}>
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={tab === item.id}
            onClick={() => changeTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <p className="farm-pond-summary">
        {t('pondCapacity', { level: stock.pondLevel, slots: capacity })} ·{' '}
        {t('domainLevel', { name: t('farm'), level: farm?.level ?? 1 })}
      </p>
      {tab === 'pond' && (
        <>
          <FarmPondWater overlay={overlay} onStock={() => changeTab('nursery')} />
          <p className="farm-muted">{t('pondFarmingHint')}</p>
        </>
      )}
      {tab === 'nursery' && overlay.own && (
        <section className="farm-fish-nursery" aria-label={t('fishNursery')}>
          <p className="farm-pond-selection" role="status">
            {fullPond
              ? t('pondFull')
              : !available(selected)
                ? t('choosePondSlot')
                : t('selectedPondSlot', { n: (selected ?? 0) + 1 })}
          </p>
          <div className="farm-pond-slot-picker">
            {Array.from({ length: 6 }, (_, slot) => (
              <button
                key={slot}
                type="button"
                aria-pressed={selected === slot}
                disabled={slot >= capacity || !available(slot)}
                onClick={() => select(slot)}
              >
                {t('pondSlot', { n: slot + 1 })} ·{' '}
                {t(slot >= capacity ? 'locked' : available(slot) ? 'empty' : 'pondSlotOccupied')}
              </button>
            ))}
          </div>
          <div className="farm-fish-catalog">
            {FISH_IDS.map((id) => {
              const spec = POND_CATALOG[id]
              const reason = buyReason(id, selected)
              return (
                <article className="farm-fry-offer" key={id} data-fish={id}>
                  <button
                    type="button"
                    className="farm-fish-offer"
                    aria-label={t('stockFryFor', { name: t(id) })}
                    aria-disabled={Boolean(reason)}
                    title={reason || t('stockFryFor', { name: t(id) })}
                    onClick={() => {
                      if (!reason && selected !== null)
                        setPending({ kind: 'buy', id, slot: selected })
                    }}
                  >
                    <img src={FARM_ASSET_URLS[`fish-${id}`]} alt="" />
                    <strong>{t(id)}</strong>
                    <span>{spec.fryCost.toLocaleString()} 🪙</span>
                    <span className="farm-fish-offer-data">
                      <span>{t('requiresFarmLevel', { n: spec.level })}</span>
                      <span>
                        {t('fryCost', {
                          coins: spec.fryCost,
                          time: farmCountdown(locale, spec.growMs),
                        })}
                      </span>
                      <span>
                        {t('fishReturn', { quantity: spec.harvestQty, coins: spec.sellPrice })}
                      </span>
                      {reason && <span>{reason}</span>}
                    </span>
                  </button>
                </article>
              )
            })}
          </div>
        </section>
      )}
      {tab === 'storage' && (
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
                    title={
                      busy ? t('actionBusy') : held === 0 ? t('noFishStock') : t('sellFishStock')
                    }
                    onClick={() => setPending({ kind: 'sell', id })}
                  >
                    {t('sell')}
                  </button>
                )}
              </article>
            )
          })}
        </section>
      )}
      {tab === 'upgrade' && overlay.own && (
        <section className="farm-pond-upgrade">
          <h3>{t('upgradePond')}</h3>
          <p>
            {locale === 'tc'
              ? '擴大池塘，可以同時養更多魚。'
              : 'Expand your pond to raise more fish at once.'}
          </p>
          {upgrade ? (
            <>
              <p>{t('farmLevelCost', { level: upgrade.level, n: upgrade.cost })}</p>
              <button
                type="button"
                className="farm-button"
                disabled={
                  busy || (farm?.level ?? 1) < upgrade.level || (farm?.coins ?? 0) < upgrade.cost
                }
                onClick={() => overlay.dispatch({ type: 'upgrade-pond' })}
              >
                {t('upgradePond')}
              </button>
            </>
          ) : (
            <p>{t('pondCapacity', { level: stock.pondLevel, slots: capacity })}</p>
          )}
        </section>
      )}
    </div>
  )
}

const FarmPondModal = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  return (
    <FarmModal title={t('fishingPond')} onClose={overlay.close} className="farm-pond-modal">
      <FarmPondContents overlay={overlay} />
    </FarmModal>
  )
}

export { FarmPondModal, FarmPondContents }
