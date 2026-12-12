import { FISH_IDS, POND_CATALOG, type FishCategory } from '../model/pond.catalog.ts'
import { useState } from 'react'
import type { FarmTextKey } from '../model/locale.helper.ts'
import { projectProduction } from '../model/production-view.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'
import { FarmModal } from './FarmModal.tsx'
import { FarmPondWater } from './FarmPondWater.tsx'
import {
  FarmFishNursery,
  FarmFishStorage,
  FarmPondTrade,
  FarmPondUpgrade,
} from './FarmPondCatalog.tsx'
import type { PondTrade } from './pond-trade.helper.ts'

type PondTab = 'pond' | 'nursery' | 'storage' | 'upgrade'
const POND_TABS: readonly { id: PondTab; label: FarmTextKey; ownerOnly: boolean }[] = [
  { id: 'pond', label: 'pond', ownerOnly: false },
  { id: 'nursery', label: 'fishNursery', ownerOnly: true },
  { id: 'storage', label: 'fishStorage', ownerOnly: false },
  { id: 'upgrade', label: 'upgradePond', ownerOnly: true },
]

const FarmPondContents = ({
  overlay,
  initialTab = 'pond',
}: {
  overlay: FarmOverlayModel
  initialTab?: PondTab
}) => {
  const { t } = useFarmLocale()
  const [category, setCategory] = useState<FishCategory | 'allFish'>('allFish')
  const fishList = FISH_IDS.filter(
    (id) => category === 'allFish' || category === POND_CATALOG[id].category,
  ).sort((a, b) => POND_CATALOG[a].level - POND_CATALOG[b].level)
  const [tab, setTab] = useState<PondTab>(initialTab)
  const [trade, setTrade] = useState<PondTrade | null>(null)
  const stock = projectProduction(overlay.viewedFarm, overlay.now)
  const busy = overlay.snapshot.busy || !overlay.viewedFarm || !overlay.myFarm
  const changeTab = (next: PondTab) => {
    setTrade(null)
    setCategory('allFish')
    setTab(next)
  }
  if (trade)
    return (
      <FarmPondTrade
        overlay={overlay}
        stock={stock}
        trade={trade}
        onDone={(stocked) => {
          setTrade(null)
          if (stocked) setTab('pond')
        }}
      />
    )
  const ownerTab = overlay.own
  return (
    <div className="farm-pond-content">
      <div className="farm-tabs" role="group" aria-label={t('pondActions')}>
        {POND_TABS.filter((item) => ownerTab || !item.ownerOnly).map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={tab === item.id}
            onClick={() => changeTab(item.id)}
          >
            {t(item.label)}
          </button>
        ))}
      </div>
      <p className="farm-pond-summary">
        {t('pondCapacity', {
          level: stock.pondLevel,
          slots: stock.pondLevel * 2,
          count: stock.pondSlots.length,
        })}{' '}
        · {t('domainLevel', { name: t('farm'), level: overlay.viewedFarm?.level ?? 1 })}
      </p>
      {tab === 'pond' && (
        <>
          <FarmPondWater overlay={overlay} onStock={() => changeTab('nursery')} />
          <p className="farm-muted">{t('pondFarmingHint')}</p>
        </>
      )}
      {(tab === 'nursery' || tab === 'storage') && (
        <div className="farm-pond-filter" role="group" aria-label={t('fishCategory')}>
          {(['allFish', 'freshwater', 'ornamental', 'coastal'] as const).map((key) => (
            <button
              type="button"
              aria-pressed={category === key}
              key={key}
              onClick={() => setCategory(key)}
            >
              {t(key)}
            </button>
          ))}
        </div>
      )}
      {tab === 'nursery' && ownerTab && (
        <FarmFishNursery overlay={overlay} stock={stock} fishList={fishList} onTrade={setTrade} />
      )}
      {tab === 'storage' && (
        <FarmFishStorage
          fishList={fishList}
          overlay={overlay}
          stock={stock}
          busy={busy}
          onTrade={setTrade}
        />
      )}
      {tab === 'upgrade' && ownerTab && (
        <FarmPondUpgrade overlay={overlay} stock={stock} busy={busy} />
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
