import type { Dispose } from '@/shared/types.ts'
import { VIEW_ACTIVITY_CONFIG } from '@/shared/constants.ts'

type ActivityDocument = Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'> & {
  documentElement?: Pick<HTMLElement, 'setAttribute' | 'removeAttribute'>
}
type ViewActivity = 'active' | 'idle' | 'hidden'
interface ActivityObserver {
  listeners: Set<(activity: ViewActivity) => void>
  get(): ViewActivity
  dispose(): void
}

const observers = new WeakMap<ActivityDocument, ActivityObserver>()

const createObserver = (target: ActivityDocument): ActivityObserver => {
  const listeners = new Set<(activity: ViewActivity) => void>()
  let activity: ViewActivity = target.hidden ? 'hidden' : 'active'
  let lastInputAt = Date.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  const publish = (next: ViewActivity): void => {
    if (activity === next) return
    activity = next
    target.documentElement?.setAttribute('data-view-activity', next)
    listeners.forEach((receive) => receive(next))
  }
  const checkIdle = (): void => {
    timer = undefined
    if (target.hidden) return
    const remaining = VIEW_ACTIVITY_CONFIG.idleMs - (Date.now() - lastInputAt)
    if (remaining > 0) timer = setTimeout(checkIdle, remaining)
    else publish('idle')
  }
  const input = (): void => {
    if (target.hidden) return
    lastInputAt = Date.now()
    if (activity !== 'idle') return
    publish('active')
    timer = setTimeout(checkIdle, VIEW_ACTIVITY_CONFIG.idleMs)
  }
  const visibility = (): void => {
    clearTimeout(timer)
    timer = undefined
    if (target.hidden) publish('hidden')
    else {
      lastInputAt = Date.now()
      publish('active')
      timer = setTimeout(checkIdle, VIEW_ACTIVITY_CONFIG.idleMs)
    }
  }
  for (const event of VIEW_ACTIVITY_CONFIG.inputEvents)
    target.addEventListener(event, input, { passive: true, capture: true })
  target.addEventListener('visibilitychange', visibility)
  target.documentElement?.setAttribute('data-view-activity', activity)
  visibility()
  return {
    listeners,
    get: () => activity,
    dispose: () => {
      clearTimeout(timer)
      for (const event of VIEW_ACTIVITY_CONFIG.inputEvents)
        target.removeEventListener(event, input, true)
      target.removeEventListener('visibilitychange', visibility)
      target.documentElement?.removeAttribute('data-view-activity')
    },
  }
}

const readViewActivity = (target: ActivityDocument = document): ViewActivity =>
  target.hidden ? 'hidden' : (observers.get(target)?.get() ?? 'active')

const observeViewActivity = (
  receive: (activity: ViewActivity) => void,
  target: ActivityDocument = document,
): Dispose => {
  let observer = observers.get(target)
  if (!observer) {
    observer = createObserver(target)
    observers.set(target, observer)
  }
  const current = observer
  current.listeners.add(receive)
  receive(current.get())
  return () => {
    current.listeners.delete(receive)
    if (current.listeners.size > 0 || observers.get(target) !== current) return
    current.dispose()
    observers.delete(target)
  }
}

export { observeViewActivity, readViewActivity }
export type { ActivityDocument, ViewActivity }
