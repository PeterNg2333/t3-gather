import { createStore, type StoreApi } from 'zustand/vanilla'
import type { Uid, User } from '@/kernel/sdk.ts'
import type { Dispose } from '@/shared/types.ts'
import { readViewActivity, type ViewActivity } from '@/shared/helpers/view-activity.helper.ts'
import { startVisibleInterval } from '@/shared/helpers/visible-interval.helper.ts'
import type { FarmPanel, FarmUiSnapshot } from '@/plugins/games/qq-farm/channel.types.ts'
import { createFarmSnapshot } from '@/plugins/games/qq-farm/farm-snapshot.helper.ts'
import type { FarmRuntime } from '@/plugins/games/qq-farm/farm.sync.ts'
import { farmText } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type {
  CropId,
  FarmAction,
  FarmActionFeedback,
  FarmTool,
} from '@/plugins/games/qq-farm/model/types.ts'
import { readVisitScene, rememberVisitScene } from './visit-scene.helper.ts'

interface Notice {
  message: string
  tone: FarmActionFeedback['tone']
  action?: FarmAction
  result?: FarmActionFeedback
}

interface OverlayPanelState {
  name: FarmPanel
  plotIndex?: number
}

interface OverlaySize {
  width: number
  height: number
}

interface FarmOverlayStoreState {
  snapshot: FarmUiSnapshot
  teammates: readonly User[]
  panel: OverlayPanelState
  now: number
  size: OverlaySize
  notice: Notice | null
}

interface FarmOverlayStoreDeps {
  readActivity(): ViewActivity
  startInterval(tick: () => void, intervalMs: number): Dispose
}

interface FarmOverlayController {
  store: StoreApi<FarmOverlayStoreState>
  subscribe(listener: () => void): Dispose
  getState(): FarmOverlayStoreState
  observeRoot(node: HTMLDivElement): Dispose | void
  start(): Dispose
  syncOwner(ownerId: Uid): void
  close(): void
  open(name: FarmPanel): void
  dispatch(action: FarmAction): void
  selectTool(tool: FarmTool): void
  plant(cropId: CropId): void
  visit(uid: Uid): void
  invite(uid: Uid): void
}

const NOTICE_DURATION_MS = {
  error: 5500,
  default: 3000,
} as const

const CLOCK_INTERVAL_MS = 1000

const isProductionPanel = (name: FarmPanel): boolean => name === 'pasture' || name === 'workshop'

const defaultOverlayDeps = (): FarmOverlayStoreDeps => ({
  readActivity: () => readViewActivity(),
  startInterval: (tick, intervalMs) => startVisibleInterval(tick, intervalMs),
})

const createNoticeController = (store: StoreApi<FarmOverlayStoreState>) => {
  let timer: ReturnType<typeof setTimeout> | null = null

  const clearTimer = (): void => {
    if (timer === null) return
    clearTimeout(timer)
    timer = null
  }

  const setNotice = (notice: Notice | null): void => {
    clearTimer()
    store.setState({ notice })
    if (!notice) return
    const delay = notice.tone === 'error' ? NOTICE_DURATION_MS.error : NOTICE_DURATION_MS.default
    timer = setTimeout(() => {
      timer = null
      store.setState((current) => (current.notice === notice ? { notice: null } : current))
    }, delay)
  }

  return { setNotice, clearTimer }
}

const createRootSizeObserver =
  (store: StoreApi<FarmOverlayStoreState>) =>
  (node: HTMLDivElement): Dispose | void => {
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      if (width <= 0 || height <= 0) return
      const current = store.getState().size
      if (current.width === width && current.height === height) return
      store.setState({ size: { width, height } })
    })
    observer.observe(node)
    return () => observer.disconnect()
  }

const publishPanelState = (runtime: FarmRuntime, store: StoreApi<FarmOverlayStoreState>): void => {
  const { panel, snapshot } = store.getState()
  runtime.channel.emit('farm:panel-state', {
    open: panel.name !== null,
    fieldCovered: snapshot.fieldReady && isProductionPanel(panel.name),
  })
}

const createOverlayActions = (
  runtime: FarmRuntime,
  store: StoreApi<FarmOverlayStoreState>,
  setPanel: (panel: OverlayPanelState) => void,
  setNotice: (notice: Notice | null) => void,
) => {
  const dispatch = (action: FarmAction): void => runtime.channel.emit('farm:dispatch', { action })
  const selectTool = (tool: FarmTool): void => runtime.channel.emit('farm:set-tool', { tool })

  const close = (): void => {
    if (isProductionPanel(store.getState().panel.name)) setNotice(null)
    setPanel({ name: null })
  }

  const open = (name: FarmPanel): void => {
    const own = store.getState().snapshot.ownerId === runtime.me.uid
    if (isProductionPanel(name)) {
      setNotice(null)
      selectTool(own ? 'smart' : 'steal')
    }
    const resolvedName = name === 'log' && !own ? 'friends' : name
    setPanel({ name: resolvedName })
  }

  const plant = (cropId: CropId): void => {
    const { panel, snapshot } = store.getState()
    const viewedFarm = snapshot.roomState?.players[snapshot.ownerId]
    const selectedPlot =
      panel.plotIndex === undefined ? undefined : viewedFarm?.plots[panel.plotIndex]
    runtime.channel.emit('farm:set-seed', { cropId })
    selectTool('plant')
    if (selectedPlot) {
      dispatch({ type: 'plant', plotIndex: selectedPlot.index, cropId, autoBuy: true })
    }
    close()
  }

  const visit = (uid: Uid): void => {
    const { panel, snapshot } = store.getState()
    if (uid === snapshot.ownerId) return
    rememberVisitScene(runtime.me.uid, runtime.location.roomId, uid, panel.name)
    if (!isProductionPanel(panel.name)) close()
    runtime.actions.visit(uid)
  }

  const invite = (uid: Uid): void => {
    const { snapshot, teammates } = store.getState()
    const name = teammates.find((mate) => mate.uid === uid)?.displayName ?? ''
    void runtime.actions
      .invite(uid)
      .then(() =>
        setNotice({ message: farmText(snapshot.locale, 'invited', { name }), tone: 'success' }),
      )
      .catch(() => setNotice({ message: farmText(snapshot.locale, 'inviteFailed'), tone: 'error' }))
  }

  return { close, open, dispatch, selectTool, plant, visit, invite }
}

const startOverlayRuntime = ({
  runtime,
  store,
  deps,
  initialOwnerId,
  initialSummaryShown,
  setPanel,
  setNotice,
  clearNoticeTimer,
}: {
  runtime: FarmRuntime
  store: StoreApi<FarmOverlayStoreState>
  deps: FarmOverlayStoreDeps
  initialOwnerId: Uid
  initialSummaryShown: boolean
  setPanel(panel: OverlayPanelState): void
  setNotice(notice: Notice | null): void
  clearNoticeTimer(): void
}): Dispose => {
  rememberVisitScene(runtime.me.uid, runtime.location.roomId, initialOwnerId, null)
  let summaryShown = initialSummaryShown
  let pendingSnapshot: FarmUiSnapshot | null = null
  let pendingTeammates: readonly User[] | null = null

  const receiveSnapshot = (next: FarmUiSnapshot): void => {
    if (deps.readActivity() !== 'active') {
      pendingSnapshot = next
      return
    }
    pendingSnapshot = null
    const previousReady = store.getState().snapshot.fieldReady
    store.setState({ snapshot: next })
    if (next.entrySummary && !summaryShown) {
      summaryShown = true
      setPanel({ name: 'entry-summary' })
      return
    }
    if (next.fieldReady !== previousReady) publishPanelState(runtime, store)
  }

  const receiveTeammates = (users: readonly User[]): void => {
    if (deps.readActivity() !== 'active') {
      pendingTeammates = users
      return
    }
    pendingTeammates = null
    store.setState({ teammates: users })
  }

  const handleNextFound = (ownerId: Uid | null): void => {
    const { snapshot, panel } = store.getState()
    if (!ownerId) {
      setNotice({ message: farmText(snapshot.locale, 'noActionableFriends'), tone: 'info' })
      return
    }
    if (ownerId === snapshot.ownerId) return
    rememberVisitScene(runtime.me.uid, runtime.location.roomId, ownerId, panel.name)
    if (!isProductionPanel(panel.name)) setPanel({ name: null })
    runtime.actions.visit(ownerId)
  }

  const disposers: Dispose[] = [
    runtime.channel.on('farm:state', receiveSnapshot),
    runtime.channel.on('farm:open-panel', ({ panel: name, plotIndex }) =>
      setPanel({ name, plotIndex }),
    ),
    runtime.channel.on('farm:feedback', ({ action, result }) =>
      setNotice({ message: result.message, tone: result.tone, action, result }),
    ),
    runtime.channel.on('farm:notice', setNotice),
    runtime.channel.on('farm:request-panel-state', () => publishPanelState(runtime, store)),
    runtime.channel.on('farm:next-found', ({ ownerId }) => handleNextFound(ownerId)),
    runtime.teammates.subscribe(receiveTeammates),
  ]

  publishPanelState(runtime, store)
  runtime.channel.emit('farm:request-sync', {})

  const stopClock = deps.startInterval(() => {
    store.setState({ now: runtime.now() })
    if (pendingSnapshot) {
      const queued = pendingSnapshot
      pendingSnapshot = null
      receiveSnapshot(queued)
    }
    if (pendingTeammates) {
      const queued = pendingTeammates
      pendingTeammates = null
      store.setState({ teammates: queued })
    }
  }, CLOCK_INTERVAL_MS)

  return () => {
    for (const dispose of disposers) dispose()
    stopClock()
    clearNoticeTimer()
    runtime.channel.emit('farm:panel-state', { open: false })
  }
}

const createFarmOverlayStore = (
  runtime: FarmRuntime,
  overrides?: Partial<FarmOverlayStoreDeps>,
): FarmOverlayController => {
  const deps: FarmOverlayStoreDeps = { ...defaultOverlayDeps(), ...overrides }
  const initialOwnerId = runtime.location.playerId ?? runtime.me.uid
  const initialPanel: OverlayPanelState = {
    name: readVisitScene(runtime.me.uid, runtime.location.roomId, initialOwnerId),
  }
  const store = createStore<FarmOverlayStoreState>(() => ({
    snapshot: createFarmSnapshot(runtime),
    teammates: runtime.teammates.get(),
    panel: initialPanel,
    now: runtime.now(),
    size: { width: 0, height: 0 },
    notice: null,
  }))

  const { setNotice, clearTimer } = createNoticeController(store)
  const setPanel = (panel: OverlayPanelState): void => {
    store.setState({ panel })
    publishPanelState(runtime, store)
  }
  const actions = createOverlayActions(runtime, store, setPanel, setNotice)

  const start = (): Dispose =>
    startOverlayRuntime({
      runtime,
      store,
      deps,
      initialOwnerId,
      initialSummaryShown: initialPanel.name !== null,
      setPanel,
      setNotice,
      clearNoticeTimer: clearTimer,
    })

  let activeSubscribers = 0
  let stopRuntime: Dispose | null = null

  const subscribe = (listener: () => void): Dispose => {
    const unlisten = store.subscribe(listener)
    activeSubscribers += 1
    if (activeSubscribers === 1) {
      stopRuntime = start()
    }
    return () => {
      unlisten()
      activeSubscribers -= 1
      if (activeSubscribers === 0 && stopRuntime) {
        stopRuntime()
        stopRuntime = null
      }
    }
  }

  return {
    store,
    subscribe,
    getState: store.getState,
    observeRoot: createRootSizeObserver(store),
    start,
    syncOwner: (ownerId) => runtime.channel.emit('farm:set-owner', { ownerId }),
    ...actions,
  }
}

export { createFarmOverlayStore }
export type {
  FarmOverlayController,
  FarmOverlayStoreDeps,
  FarmOverlayStoreState,
  Notice,
  OverlayPanelState,
  OverlaySize,
}
