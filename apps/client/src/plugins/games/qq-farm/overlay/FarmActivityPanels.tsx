import { useFarmLocale } from './locale.context.ts'
import { FarmBarnModal } from './FarmBarnModal.tsx'
import { FarmShopModal } from './FarmShopModal.tsx'
import { FarmModal } from './FarmModal.tsx'
import { FarmSeedsPanel } from './FarmSeedsPanel.tsx'
import { FarmToolsModal } from './FarmToolsModal.tsx'
import { FarmDogModal } from './FarmDogModal.tsx'
import type { GameRuntimeContext } from '@/kernel/sdk.ts'
import type { FarmChannel } from '@/plugins/games/qq-farm/channel.types.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { farmBatchCounts } from '../model/production-view.helper.ts'

interface FarmPanelProps {
  runtime: GameRuntimeContext<FarmChannel>
  overlay: FarmOverlayModel
}

const FarmActivityPanels = ({ overlay }: FarmPanelProps) => {
  const {
    panel,
    snapshot,
    myFarm,
    viewedFarm,
    own,
    selectedPlot,
    now,
    close,
    open,
    dispatch,
    selectTool,
    plant,
  } = overlay
  const { t } = useFarmLocale()
  const counts = farmBatchCounts(viewedFarm, now)
  return (
    <>
      {panel.name === 'seeds' && (
        <FarmModal title={t('chooseSeed')} onClose={close}>
          <FarmSeedsPanel
            farm={myFarm}
            busy={snapshot.busy}
            mode="plant"
            plot={selectedPlot}
            onPlant={plant}
            onDispatch={dispatch}
          />
        </FarmModal>
      )}
      {panel.name === 'shop' && (
        <FarmShopModal
          myFarm={myFarm}
          busy={snapshot.busy}
          onDispatch={dispatch}
          onSelectSeed={plant}
          onClose={close}
          onOpenDog={() => open('dog')}
        />
      )}
      {panel.name === 'barn' && (
        <FarmBarnModal myFarm={myFarm} busy={snapshot.busy} onDispatch={dispatch} onClose={close} />
      )}
      {panel.name === 'tools' && (
        <FarmToolsModal
          farm={myFarm}
          own={own}
          onSelect={selectTool}
          onMarket={() => open('shop')}
          onClose={close}
          batchActions={{
            busy: snapshot.busy || !myFarm || !viewedFarm,
            careCount: counts.care,
            clearCount: counts.plow,
            onCare: () => dispatch({ type: 'care-all', ownerId: snapshot.ownerId }),
            onClear: () => dispatch({ type: 'plow-all' }),
          }}
        />
      )}
      {panel.name === 'dog' && (
        <FarmDogModal
          farm={viewedFarm}
          own={own}
          busy={snapshot.busy}
          now={now}
          onDispatch={dispatch}
          onClose={close}
        />
      )}
    </>
  )
}

export { FarmActivityPanels }
