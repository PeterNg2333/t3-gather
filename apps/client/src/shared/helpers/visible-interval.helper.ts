import type { Dispose } from '@/shared/types.ts'
import { observeViewActivity } from './view-activity.helper.ts'

type ClockDocument = Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>

const startVisibleInterval = (
  tick: () => void,
  intervalMs: number,
  target: ClockDocument = document,
): Dispose => {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0 || intervalMs > 2_147_483_647)
    throw new RangeError('Visible interval must be within the supported timer range.')
  let timer: ReturnType<typeof setInterval> | undefined
  const stopActivity = observeViewActivity((activity): void => {
    clearInterval(timer)
    timer = undefined
    if (activity !== 'active') return
    tick()
    timer = setInterval(tick, intervalMs)
  }, target)
  return () => {
    clearInterval(timer)
    stopActivity()
  }
}

export { startVisibleInterval }
