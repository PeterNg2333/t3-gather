import type { StoreApi } from 'zustand/vanilla'
import type { FarmAction, FarmActionFeedback } from '@/plugins/games/qq-farm/model/types.ts'

interface Notice {
  message: string
  tone: FarmActionFeedback['tone']
  action?: FarmAction
  result?: FarmActionFeedback
}

const NOTICE_DURATION_MS = {
  error: 5500,
  default: 3000,
} as const

const createNoticeController = (store: StoreApi<{ notice: Notice | null }>) => {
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

export { createNoticeController }
export type { Notice }
