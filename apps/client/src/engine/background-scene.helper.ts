import type { Dispose } from '@/shared/types.ts'
import { VIEW_ACTIVITY_CONFIG } from '@/shared/constants.ts'

type SceneDocument = Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>

const mountBackgroundScene = (
  mount: () => Dispose,
  target: SceneDocument | null = typeof document === 'undefined' ? null : document,
): Dispose => {
  let unmount: Dispose | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  const release = (): void => {
    const cleanup = unmount
    unmount = null
    cleanup?.()
  }
  const sync = (): void => {
    if (disposed) return
    if (!target?.hidden) {
      clearTimeout(timer)
      timer = undefined
      unmount ??= mount()
    } else if (unmount && timer === undefined) {
      timer = setTimeout(() => {
        timer = undefined
        if (target.hidden) release()
      }, VIEW_ACTIVITY_CONFIG.backgroundReleaseMs)
    }
  }
  target?.addEventListener('visibilitychange', sync)
  sync()
  return () => {
    if (disposed) return
    disposed = true
    clearTimeout(timer)
    target?.removeEventListener('visibilitychange', sync)
    release()
  }
}

export { mountBackgroundScene }
