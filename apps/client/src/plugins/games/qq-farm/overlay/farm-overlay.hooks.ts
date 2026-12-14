import { useCallback, useMemo, useSyncExternalStore, type Ref } from 'react'
import type { FarmRuntime } from '../farm.sync.ts'
import { createFarmOverlayStore } from './farm-overlay.store.ts'

const useFarmOverlay = (runtime: FarmRuntime) => {
  const controller = useMemo(() => createFarmOverlayStore(runtime), [runtime])
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState)

  const ownerId = runtime.location.playerId ?? runtime.me.uid
  const rootRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return
      controller.syncOwner(ownerId)
      return controller.observeRoot(node)
    },
    [controller, ownerId],
  )

  const myFarm = state.snapshot.roomState?.players[runtime.me.uid]
  const viewedFarm = state.snapshot.roomState?.players[state.snapshot.ownerId]
  const own = state.snapshot.ownerId === runtime.me.uid
  const selectedPlot =
    state.panel.plotIndex === undefined ? undefined : viewedFarm?.plots[state.panel.plotIndex]

  return {
    channel: runtime.channel,
    snapshot: state.snapshot,
    teammates: state.teammates,
    panel: state.panel,
    now: state.now,
    size: state.size,
    notice: state.notice,
    root: rootRef as Ref<HTMLDivElement>,
    myFarm,
    viewedFarm,
    own,
    selectedPlot,
    close: controller.close,
    open: controller.open,
    dispatch: controller.dispatch,
    selectTool: controller.selectTool,
    plant: controller.plant,
    visit: controller.visit,
    invite: controller.invite,
  }
}

type FarmOverlayModel = ReturnType<typeof useFarmOverlay>

export { useFarmOverlay }
export type { FarmOverlayModel }
export type { Notice } from './farm-overlay.store.ts'
