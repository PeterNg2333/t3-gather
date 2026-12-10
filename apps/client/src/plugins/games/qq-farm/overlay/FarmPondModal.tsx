import { useState } from 'react'
import { POND_UPGRADES } from '../model/pond.catalog.ts'
import { projectProduction } from '../model/production-view.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'
import { FarmModal } from './FarmModal.tsx'
import { FarmPondSlot } from './FarmPondSlot.tsx'
import { FarmFishNursery, FarmFishStorage } from './FarmPondCatalog.tsx'

const FarmPondUpgrade = ({
  overlay,
  stock,
  busy,
}: {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  busy: boolean
}) => {
  const { t } = useFarmLocale()
  const farm = overlay.viewedFarm
  const upgrade = POND_UPGRADES[stock.pondLevel]
  if (!overlay.own || !upgrade) return null
  const reason = busy
    ? t('actionBusy')
    : (farm?.level ?? 1) < upgrade.level
      ? t('requiresFarmLevel', { n: upgrade.level })
      : (farm?.coins ?? 0) < upgrade.cost
        ? t('notEnoughCoins')
        : ''
  return (
    <div className="farm-upgrade-offer">
      <span>{t('farmLevelCost', { level: upgrade.level, n: upgrade.cost })}</span>
      <button
        className="farm-button secondary"
        type="button"
        disabled={Boolean(reason)}
        title={reason || t('hintUpgrade')}
        onClick={() => overlay.dispatch({ type: 'upgrade-pond' })}
      >
        {t('upgradePond')}
      </button>
    </div>
  )
}

const FarmPondContents = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  const [selected, select] = useState<number | null>(null)
  const [tab, setTab] = useState<'nursery' | 'storage'>('nursery')
  const stock = projectProduction(overlay.viewedFarm, overlay.now)
  const busy = overlay.snapshot.busy || !overlay.viewedFarm || !overlay.myFarm
  const selectSlot = (slot: number): void => {
    select(slot)
    setTab('nursery')
  }
  return (
    <div className="farm-pond-content">
      <p className="farm-pond-summary">
        {t('pondCapacity', { level: stock.pondLevel, slots: stock.pondLevel * 2 })} ·{' '}
        {t('domainLevel', { name: t('farm'), level: overlay.viewedFarm?.level ?? 1 })}
      </p>
      <div className="farm-pond-slots">
        {Array.from({ length: 6 }, (_, slot) => (
          <FarmPondSlot
            key={slot}
            overlay={overlay}
            stock={stock}
            slot={slot}
            selected={selected}
            busy={busy}
            onSelect={selectSlot}
          />
        ))}
      </div>
      <FarmPondUpgrade overlay={overlay} stock={stock} busy={busy} />
      <p className="farm-muted">{t('pondFarmingHint')}</p>
      <div className="farm-tabs" role="group" aria-label={t('pondActions')}>
        {overlay.own && (
          <button type="button" aria-pressed={tab === 'nursery'} onClick={() => setTab('nursery')}>
            {t('fishNursery')}
          </button>
        )}
        <button type="button" aria-pressed={tab === 'storage'} onClick={() => setTab('storage')}>
          {t('fishStorage')}
        </button>
      </div>
      {overlay.own && tab === 'nursery' && (
        <FarmFishNursery overlay={overlay} stock={stock} selected={selected} />
      )}
      {(tab === 'storage' || !overlay.own) && (
        <FarmFishStorage overlay={overlay} stock={stock} busy={busy} />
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
