import { FarmModal } from './FarmModal.tsx'
import { FarmEnclosureCare } from './FarmPastureContext.tsx'
import { useId, useState } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { ANIMAL_CATALOG, ANIMAL_IDS } from '../model/pasture.catalog.ts'
import { getProgress } from '../model/progression.helper.ts'
import { enclosureCapacity } from '../model/pasture.helper.ts'
import { farmDuration } from '../model/locale.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { AnimalId, Enclosure } from '../model/types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { LockKeyhole, Timer } from 'lucide-react'
import { FarmPurchaseConfirm } from './FarmPurchaseConfirm.tsx'
import { useFarmLocale } from './locale.context.ts'

const AnimalOffer = ({
  id,
  reason,
  onSelect,
}: {
  id: AnimalId
  reason: string
  onSelect(): void
}) => {
  const { locale, t } = useFarmLocale()
  const description = useId()
  const animal = ANIMAL_CATALOG[id]
  return (
    <article data-species={id}>
      <button
        type="button"
        className="farm-market-select farm-animal-offer"
        aria-label={t(id)}
        aria-describedby={description}
        aria-disabled={!!reason || undefined}
        onClick={() => {
          if (!reason) onSelect()
        }}
      >
        <img src={FARM_ASSET_URLS[`actor-${id}`]} alt="" />
        <strong>{t(id)}</strong>
        <span id={description}>
          <b>{t('rewardCoins', { n: animal.cost.toLocaleString() })}</b>
          <span>
            <Timer size={14} aria-hidden />
            {t('duration', { time: farmDuration(locale, animal.growMs) })}
          </span>
          <span>
            {t(animal.byproductId)} ×{animal.batchQty} · {farmDuration(locale, animal.cycleMs)} ×
            {animal.maxCycles}
          </span>
          <span>{t('sellPrice', { n: animal.byproductPrice })}</span>
          {reason && (
            <span className="farm-animal-limit">
              <LockKeyhole size={13} aria-hidden />
              {reason}
            </span>
          )}
        </span>
      </button>
    </article>
  )
}

const FarmPastureShopModal = ({
  overlay,
  stock,
  initialTab,
  onClose = overlay.close,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  initialTab?: Enclosure
  onClose?(): void
}) => {
  const { t } = useFarmLocale()
  const [tab, setTab] = useState<Enclosure>(initialTab ?? 'nest')
  const [pending, setPending] = useState<AnimalId | null>(null)
  const farm = overlay.viewedFarm
  const reasonFor = (id: AnimalId): string => {
    const spec = ANIMAL_CATALOG[id]
    if (!overlay.own) return t('ownFarmOnly')
    if (overlay.snapshot.busy || !farm) return t('actionBusy')
    if (getProgress(farm, 'pasture').level < spec.level)
      return t('requiresPastureLevel', { n: spec.level })
    if (
      stock.animals.filter((animal) => animal.enclosure === spec.enclosure).length >=
      enclosureCapacity(farm, stock, spec.enclosure)
    )
      return t('enclosureFull')
    return farm.coins < spec.cost ? t('notEnoughCoins') : ''
  }
  const confirmation = pending && (
    <FarmPurchaseConfirm
      name={t(pending)}
      imageUrl={FARM_ASSET_URLS[`actor-${pending}`]}
      offers={[
        { currency: 'coins', unitPrice: ANIMAL_CATALOG[pending].cost, balance: farm?.coins ?? 0 },
      ]}
      reason={reasonFor(pending)}
      disabled={overlay.snapshot.busy}
      onCancel={() => setPending(null)}
      onConfirm={() => {
        if (reasonFor(pending)) return
        overlay.dispatch({ type: 'buy-animal', species: pending })
        setPending(null)
      }}
    />
  )
  return (
    <FarmModal
      viewport
      className="farm-animal-market"
      title={t(initialTab ? tab : 'animalShop')}
      onClose={onClose}
    >
      {confirmation ?? (
        <>
          {initialTab && <FarmEnclosureCare overlay={overlay} stock={stock} enclosure={tab} />}
          <div className="farm-animal-tools">
            <div className="farm-tabs" role="group" aria-label={t('animalShop')}>
              {(['nest', 'pen'] as const).map((name) => {
                const used = stock.animals.filter((animal) => animal.enclosure === name).length
                const capacity = enclosureCapacity(farm, stock, name)
                return (
                  <button
                    key={name}
                    type="button"
                    aria-label={t(name)}
                    aria-pressed={tab === name}
                    onClick={() => setTab(name)}
                  >
                    {t('enclosureCapacity', { name: t(name), used, capacity })}
                  </button>
                )
              })}
            </div>
            <strong>{(farm?.coins ?? 0).toLocaleString()} 🪙</strong>
          </div>
          <div className="farm-animal-grid" data-market="animals">
            {ANIMAL_IDS.filter((id) => ANIMAL_CATALOG[id].enclosure === tab).map((id) => (
              <AnimalOffer
                key={id}
                id={id}
                reason={reasonFor(id)}
                onSelect={() => setPending(id)}
              />
            ))}
          </div>
        </>
      )}
    </FarmModal>
  )
}
export { FarmPastureShopModal }
