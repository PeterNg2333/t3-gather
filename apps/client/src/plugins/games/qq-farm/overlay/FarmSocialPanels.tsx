import { FarmFriendsModal } from './FarmFriendsModal.tsx'
import { FarmSoilModal } from './FarmSoilModal.tsx'
import { FarmPlotModal } from './FarmPlotModal.tsx'
import type { FarmRuntime } from '../farm.sync.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'

interface FarmPanelProps {
  runtime: FarmRuntime
  overlay: FarmOverlayModel
}

const FarmSocialPanels = ({ runtime, overlay }: FarmPanelProps) => {
  const {
    panel,
    snapshot,
    teammates,
    viewedFarm,
    own,
    selectedPlot,
    now,
    myFarm,
    close,
    open,
    dispatch,
    visit,
    invite,
  } = overlay
  return (
    <>
      {(panel.name === 'friends' || panel.name === 'log') && (
        <FarmFriendsModal
          initialTab={panel.name}
          me={runtime.me}
          teammates={teammates}
          roomState={snapshot.roomState}
          farmSeats={snapshot.farmSeats}
          channel={runtime.channel}
          viewedFarm={viewedFarm}
          ownerId={snapshot.ownerId}
          now={now}
          onVisit={visit}
          onInvite={invite}
          onChat={(uid) => {
            close()
            runtime.actions.chat(uid)
          }}
          onClose={close}
        />
      )}
      {panel.name === 'soil' && (
        <FarmSoilModal
          myFarm={myFarm}
          busy={snapshot.busy}
          initialPlot={panel.plotIndex}
          onDispatch={dispatch}
          onClose={close}
        />
      )}
      {panel.name === 'plot' && selectedPlot && viewedFarm && (
        <FarmPlotModal
          plot={selectedPlot}
          farm={viewedFarm}
          own={own}
          busy={snapshot.busy}
          now={now}
          onDispatch={dispatch}
          onTools={() => open('tools')}
          onClose={close}
        />
      )}
    </>
  )
}

export { FarmSocialPanels }
