import { useState } from 'react'
import type { CropId, FarmAction, PlayerFarm } from '../model/types.ts'
import { FarmModal } from './FarmModal.tsx'
import { FarmSeedsPanel } from './FarmSeedsPanel.tsx'
import { FarmShopItems } from './FarmShopItems.tsx'
import { FarmBarnContents } from './FarmBarnModal.tsx'
import { useFarmLocale } from './locale.context.ts'

interface FarmShopModalProps {
  myFarm: PlayerFarm | undefined
  busy: boolean
  onDispatch(action: FarmAction): void
  onSelectSeed(crop: CropId): void
  onClose(): void
  onOpenDog(): void
}
const FarmShopModal = (props: FarmShopModalProps) => {
  const { t } = useFarmLocale()
  const [tab, setTab] = useState<'seeds' | 'items' | 'sell'>('seeds')
  return (
    <FarmModal title={t('market')} onClose={props.onClose} className="farm-market-modal">
      <div className="farm-tabs" role="group" aria-label={t('market')}>
        <button type="button" aria-pressed={tab === 'seeds'} onClick={() => setTab('seeds')}>
          {t('seeds')}
        </button>
        <button type="button" aria-pressed={tab === 'items'} onClick={() => setTab('items')}>
          {t('tools')}
        </button>
        <button type="button" aria-pressed={tab === 'sell'} onClick={() => setTab('sell')}>
          {t('sell')}
        </button>
        <button type="button" onClick={props.onOpenDog}>
          {t('pets')}
        </button>
      </div>
      {tab === 'seeds' && (
        <FarmSeedsPanel
          farm={props.myFarm}
          busy={props.busy}
          mode="shop"
          onDispatch={props.onDispatch}
          onPlant={props.onSelectSeed}
        />
      )}
      {tab === 'items' && (
        <FarmShopItems myFarm={props.myFarm} busy={props.busy} onDispatch={props.onDispatch} />
      )}
      {tab === 'sell' && (
        <FarmBarnContents myFarm={props.myFarm} busy={props.busy} onDispatch={props.onDispatch} />
      )}
    </FarmModal>
  )
}
export { FarmShopModal }
