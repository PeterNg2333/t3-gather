import { useEffect, useRef, useState } from 'react'
import type { User } from '@/kernel/sdk.ts'
import { createFarmSnapshot } from '@/plugins/games/qq-farm/farm-snapshot.helper.ts'
import type { FarmChannel, FarmPanel } from '@/plugins/games/qq-farm/channel.types.ts'
import type { FarmAction, FarmActionFeedback } from '@/plugins/games/qq-farm/model/types.ts'
import type { GameRuntimeContext } from '@/kernel/sdk.ts'
import { readVisitScene, rememberVisitScene } from './visit-scene.helper.ts'

interface Notice {
  message: string
  tone: FarmActionFeedback['tone']
  action?: FarmAction
  result?: FarmActionFeedback
}
const useFarmOverlayState = (runtime: GameRuntimeContext<FarmChannel>) => {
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
  const [size, setSize] = useState({ width: 390, height: 700 })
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
    const off = [
      runtime.channel.on('farm:state', (state) => {
        setSnapshot(state)
        if (state.entrySummary && !summaryShown.current) {
          summaryShown.current = true
          setPanel({ name: 'entry-summary' })
        }
      }),
      runtime.channel.on('farm:open-panel', ({ panel: name, plotIndex }) =>
        setPanel({ name, plotIndex }),
      ),
      runtime.channel.on('farm:feedback', ({ action, result }) =>
        setNotice({ message: result.message, tone: result.tone, action, result }),
      ),
      runtime.channel.on('farm:notice', setNotice),
      runtime.teammates.subscribe(setTeammates),
    ]
    runtime.channel.emit('farm:request-sync', {})
    const updateClock = (): void => {
      if (document.visibilityState !== 'hidden') setNow(runtime.now())
    }
    const timer = window.setInterval(updateClock, 1000)
    document.addEventListener('visibilitychange', updateClock)
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height }),
    )
    if (root.current) observer.observe(root.current)
    return () => {
      off.forEach((dispose) => dispose())
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', updateClock)
      observer.disconnect()
    }
  }, [runtime])
  useEffect(() => {
    runtime.channel.emit('farm:set-owner', { ownerId: runtime.location.playerId ?? runtime.me.uid })
  }, [runtime, runtime.location.playerId])
  useEffect(() => {
    runtime.channel.emit('farm:panel-state', { open: panel.name !== null })
    return () => runtime.channel.emit('farm:panel-state', { open: false })
  }, [runtime, panel.name, snapshot.ready])
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), notice.tone === 'error' ? 5500 : 3000)
    return () => window.clearTimeout(timer)
  }, [notice])
  return { snapshot, teammates, panel, setPanel, now, size, notice, setNotice, root }
}

export { useFarmOverlayState }
export type { Notice }
