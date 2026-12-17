import { useCallback } from 'react'
import type { FarmRuntime } from '../farm.sync.ts'

const useFriendInterest = <TElement extends HTMLElement>(
  channel: FarmRuntime['channel'],
  uid: string,
  source: 'rail' | 'friends' | 'bank',
  enabled = true,
) =>
  useCallback(
    (target: TElement | null): (() => void) | void => {
      if (!target || !enabled) return
      const observer = new IntersectionObserver(([entry]) => {
        channel.emit('farm:friend-interest', {
          source,
          uid,
          visible: entry?.isIntersecting === true,
        })
      })
      observer.observe(target)
      return () => {
        observer.disconnect()
        channel.emit('farm:friend-interest', { source, uid, visible: false })
      }
    },
    [channel, uid, source, enabled],
  )

export { useFriendInterest }
