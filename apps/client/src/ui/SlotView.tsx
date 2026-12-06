import { useEffect, useRef } from 'react'
import type { MountFn, SlotEntry } from '@/kernel/sdk.ts'
import { ErrorBoundary } from './ErrorBoundary.tsx'

interface SlotViewProps {
  entry: SlotEntry
  className?: string
}

const MountedSlot = ({ mount, className }: { mount: MountFn; className?: string }) => {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    return container ? mount(container, undefined) : undefined
  }, [mount])

  return <div ref={containerRef} className={className} />
}

const SlotView = ({ entry, className }: SlotViewProps) => (
  <ErrorBoundary
    fallback={(error) => (
      <p role="alert" className="m-3 rounded-lg bg-rose-500/15 p-3 text-sm text-rose-200">
        {entry.label ?? entry.id} stopped working: {error.message}
      </p>
    )}
  >
    {'Component' in entry ? (
      <div className={className}>
        <entry.Component />
      </div>
    ) : (
      <MountedSlot mount={entry.mount} className={className} />
    )}
  </ErrorBoundary>
)

export { SlotView }
