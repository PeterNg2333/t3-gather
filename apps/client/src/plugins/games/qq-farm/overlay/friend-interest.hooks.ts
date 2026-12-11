import { useEffect, useRef } from 'react'
import type { FarmRuntime } from '../farm.sync.ts'

const useFriendInterest = <TElement extends HTMLElement>(
  channel: FarmRuntime['channel'],
  uid: string,
  source: 'rail' | 'friends',
  enabled = true,
) => {
  const element = useRef<TElement>(null)
  useEffect(() => {
    const target = element.current
    if (!target || !enabled) return
    const observer = new IntersectionObserver(([entry]) => {
      channel.emit('farm:friend-interest', { source, uid, visible: entry?.isIntersecting === true })
    })
    observer.observe(target)
    return () => {
      observer.disconnect()
      channel.emit('farm:friend-interest', { source, uid, visible: false })
    }
  }, [channel, uid, source, enabled])
  return element
}

export { useFriendInterest }
