import { useEffect, useState } from 'react'
import type { GameOverlayProps, Uid, User } from '@/kernel/sdk.ts'
import { FarmBarnModal } from './FarmBarnModal.tsx'
import { FarmFriendsModal } from './FarmFriendsModal.tsx'
import { FarmHudBar } from './FarmHudBar.tsx'
import { FarmShopModal } from './FarmShopModal.tsx'
import { FarmSoilModal } from './FarmSoilModal.tsx'
import { FarmToolDock } from './FarmToolDock.tsx'
import type { FarmChannel, FarmUiSnapshot } from './channel.types.ts'
import type { CropId, FarmAction, FarmTool } from './types.ts'

type ActivePanel = 'shop' | 'barn' | 'friends' | 'soil' | 'log' | null

const FarmOverlay = ({ runtime }: GameOverlayProps<FarmChannel>) => {
  const [snapshot, setSnapshot] = useState<FarmUiSnapshot>({
    roomState: null,
    ownerId: runtime.location.playerId ?? runtime.me.uid,
    selectedTool:
      (runtime.location.playerId ?? runtime.me.uid) === runtime.me.uid ? 'smart' : 'steal',
    selectedSeed: 'radish',
    busy: false,
    statusMessage: 'Opening QQ Farm...',
    statusTone: 'info',
    ready: false,
  })
  const [teammates, setTeammates] = useState<readonly User[]>(() => runtime.teammates.get())
  const [activePanel, setActivePanel] = useState<ActivePanel>(null)
  const [clockTick, setClockTick] = useState<number>(() => runtime.now())

  useEffect(() => {
    const offState = runtime.channel.on('farm:state', (nextSnapshot) => {
      setSnapshot(nextSnapshot)
    })
    const offPanel = runtime.channel.on('farm:open-panel', ({ panel }) => {
      setActivePanel(panel)
    })
    const offTeammates = runtime.teammates.subscribe((nextTeammates) => {
      setTeammates(nextTeammates)
    })
    runtime.channel.emit('farm:request-sync', {})

    const timer = window.setInterval(() => {
      setClockTick(runtime.now())
    }, 1000)

    return () => {
      offState()
      offPanel()
      offTeammates()
      window.clearInterval(timer)
    }
  }, [runtime])

  useEffect(() => {
    const targetOwner = runtime.location.playerId ?? runtime.me.uid
    runtime.channel.emit('farm:set-owner', { ownerId: targetOwner })
  }, [runtime, runtime.location.playerId])

  const myFarm = snapshot.roomState?.players[runtime.me.uid]
  const viewedFarm = snapshot.roomState?.players[snapshot.ownerId]
  const isOwnFarm = snapshot.ownerId === runtime.me.uid
  const ownerName = isOwnFarm
    ? runtime.me.displayName
    : (viewedFarm?.displayName ??
      teammates.find((mate) => mate.uid === snapshot.ownerId)?.displayName ??
      'Teammate')

  const dispatchAction = (action: FarmAction): void => {
    runtime.channel.emit('farm:dispatch', { action })
  }

  const selectTool = (tool: FarmTool): void => {
    runtime.channel.emit('farm:set-tool', { tool })
  }

  const selectSeed = (cropId: CropId): void => {
    runtime.channel.emit('farm:set-seed', { cropId })
  }

  const visitOwner = (uid: Uid): void => {
    runtime.channel.emit('farm:set-owner', { ownerId: uid })
    runtime.actions.visit(uid)
  }

  const inviteMate = (uid: Uid): void => {
    const mateName = teammates.find((mate) => mate.uid === uid)?.displayName ?? 'teammate'
    void runtime.actions
      .invite(uid)
      .then(() => {
        runtime.actions.toast(`Invited ${mateName} to QQ Farm!`, { tone: 'success' })
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Could not send invite.'
        runtime.actions.toast(message, { tone: 'error' })
      })
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between select-none">
      <FarmHudBar
        myFarm={myFarm}
        viewedFarm={viewedFarm}
        ownerName={ownerName}
        isOwnFarm={isOwnFarm}
        now={clockTick}
        statusMessage={snapshot.statusMessage}
        statusTone={snapshot.statusTone}
        busy={snapshot.busy}
        onReturnHome={() => visitOwner(runtime.me.uid)}
        onClaimVouchers={() => dispatchAction({ type: 'claim-t3-vouchers' })}
        onOpenFriends={() => setActivePanel('friends')}
        onOpenLog={() => setActivePanel('log')}
        onOpenShop={() => setActivePanel('shop')}
        onFeedDog={() => dispatchAction({ type: 'feed-dog' })}
        onExit={() => runtime.actions.exit()}
      />

      <FarmToolDock
        myFarm={myFarm}
        isOwnFarm={isOwnFarm}
        selectedTool={snapshot.selectedTool}
        selectedSeed={snapshot.selectedSeed}
        onSelectTool={selectTool}
        onSelectSeed={selectSeed}
        onOpenShop={() => setActivePanel('shop')}
        onOpenBarn={() => setActivePanel('barn')}
        onOpenSoil={() => setActivePanel('soil')}
        onReturnHome={() => visitOwner(runtime.me.uid)}
      />

      {activePanel === 'shop' && (
        <FarmShopModal
          myFarm={myFarm}
          busy={snapshot.busy}
          onDispatch={dispatchAction}
          onSelectSeed={selectSeed}
          onClose={() => setActivePanel(null)}
        />
      )}

      {activePanel === 'barn' && (
        <FarmBarnModal
          myFarm={myFarm}
          busy={snapshot.busy}
          onDispatch={dispatchAction}
          onClose={() => setActivePanel(null)}
        />
      )}

      {(activePanel === 'friends' || activePanel === 'log') && (
        <FarmFriendsModal
          initialTab={activePanel}
          me={runtime.me}
          teammates={teammates}
          roomState={snapshot.roomState}
          viewedFarm={viewedFarm}
          ownerId={snapshot.ownerId}
          now={clockTick}
          onVisit={visitOwner}
          onInvite={inviteMate}
          onChat={(uid) => runtime.actions.chat(uid)}
          onClose={() => setActivePanel(null)}
        />
      )}

      {activePanel === 'soil' && (
        <FarmSoilModal
          myFarm={myFarm}
          busy={snapshot.busy}
          onDispatch={dispatchAction}
          onClose={() => setActivePanel(null)}
        />
      )}
    </div>
  )
}

export { FarmOverlay }
export default FarmOverlay
