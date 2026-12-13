import { useEffect, useRef, useState } from 'react'
import type { User } from '@/kernel/sdk.ts'
import { createFarmSnapshot } from '@/plugins/games/qq-farm/farm-snapshot.helper.ts'
import type { FarmPanel } from '@/plugins/games/qq-farm/channel.types.ts'
import type { FarmAction, FarmActionFeedback } from '@/plugins/games/qq-farm/model/types.ts'
import type { FarmRuntime } from '../farm.sync.ts'
import type { FarmUiSnapshot } from '../channel.types.ts'
import { startVisibleInterval } from '@/shared/helpers/visible-interval.helper.ts'
import { readViewActivity } from '@/shared/helpers/view-activity.helper.ts'
import { readVisitScene, rememberVisitScene } from './visit-scene.helper.ts'

interface Notice {
  message: string
  tone: FarmActionFeedback['tone']
  action?: FarmAction
  result?: FarmActionFeedback
}
const useFarmOverlayState = (runtime: FarmRuntime) => {
  const [snapshot, setSnapshot] = useState(() => createFarmSnapshot(runtime))
  const [teammates, setTeammates] = useState<readonly User[]>(() => runtime.teammates.get())
  const [panel, setPanel] = useState<{ name: FarmPanel; plotIndex?: number }>(() => ({
    name: readVisitScene(
      runtime.me.uid,
      runtime.location.roomId,
      runtime.location.playerId ?? runtime.me.uid,
    ),
  }))
  const [now, setNow] = useState(() => runtime.now())
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [notice, setNotice] = useState<Notice | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const summaryShown = useRef(panel.name !== null)
  useEffect(() => {
    rememberVisitScene(
      runtime.me.uid,
      runtime.location.roomId,
      runtime.location.playerId ?? runtime.me.uid,
      null,
    )
  }, [runtime])
  useEffect(() => {
    let pendingSnapshot: FarmUiSnapshot | null = null
    let pendingTeammates: readonly User[] | null = null
    const receiveSnapshot = (state: FarmUiSnapshot): void => {
      if (readViewActivity() !== 'active') {
        pendingSnapshot = state
        return
      }
      pendingSnapshot = null
      setSnapshot(state)
      if (state.entrySummary && !summaryShown.current) {
        summaryShown.current = true
        setPanel({ name: 'entry-summary' })
      }
    }
    const off = [
      runtime.channel.on('farm:state', receiveSnapshot),
      runtime.channel.on('farm:open-panel', ({ panel: name, plotIndex }) =>
        setPanel({ name, plotIndex }),
      ),
      runtime.channel.on('farm:feedback', ({ action, result }) =>
        setNotice({ message: result.message, tone: result.tone, action, result }),
      ),
      runtime.channel.on('farm:notice', setNotice),
      runtime.teammates.subscribe((users) => {
        if (readViewActivity() !== 'active') pendingTeammates = users
        else {
          pendingTeammates = null
          setTeammates(users)
        }
      }),
    ]
    runtime.channel.emit('farm:request-sync', {})
    const stopClock = startVisibleInterval(() => {
      setNow(runtime.now())
      if (pendingSnapshot) {
        receiveSnapshot(pendingSnapshot)
        pendingSnapshot = null
      }
      if (pendingTeammates) {
        setTeammates(pendingTeammates)
        pendingTeammates = null
      }
    }, 1000)
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) setSize({ width, height })
    })
    if (root.current) observer.observe(root.current)
    return () => {
      off.forEach((dispose) => dispose())
      stopClock()
      observer.disconnect()
    }
  }, [runtime])
  useEffect(() => {
    runtime.channel.emit('farm:set-owner', { ownerId: runtime.location.playerId ?? runtime.me.uid })
  }, [runtime, runtime.location.playerId])
  useFieldVisibility(runtime, panel.name, snapshot.fieldReady)
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), notice.tone === 'error' ? 5500 : 3000)
    return () => window.clearTimeout(timer)
  }, [notice])
  return { snapshot, teammates, panel, setPanel, now, size, notice, setNotice, root }
}

const useFieldVisibility = (runtime: FarmRuntime, name: FarmPanel, ready: boolean) => {
  useEffect(() => {
    const publishPanel = (): void =>
      runtime.channel.emit('farm:panel-state', {
        open: name !== null,
        fieldCovered: ready && (name === 'pasture' || name === 'workshop'),
      })
    const stop = runtime.channel.on('farm:request-panel-state', publishPanel)
    publishPanel()
    return stop
  }, [runtime, name, ready])
  useEffect(() => () => runtime.channel.emit('farm:panel-state', { open: false }), [runtime])
}

export { useFarmOverlayState }
export type { Notice }
