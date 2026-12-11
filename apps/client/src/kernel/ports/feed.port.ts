import type { Dispose } from '@/shared/types.ts'

type Interest = 'focus' | 'detect' | 'view'

type FeedArea = 'lobby' | 'game'

interface FeedGate {
  area?: FeedArea
  hidden?: 'grace' | 'close'
}

interface FeedKey<TValue> {
  id: string
  gate?: FeedGate
  replay?: 'latest' | 'none'
  open(receive: (value: TValue) => void, fail: (error: Error) => void): Dispose
}

interface FeedStats {
  feeds: number
  listeners: number
  watchers: number
}

interface FeedVisibility {
  isActive(): boolean
  onChange(listener: (active: boolean) => void): Dispose
}

interface FeedRegistry {
  watch<TValue>(
    key: FeedKey<TValue>,
    interest: Interest,
    receive: (value: TValue) => void,
    fail: (error: Error) => void,
  ): Dispose
  stats(): FeedStats
}

export type { FeedArea, FeedGate, FeedKey, FeedRegistry, FeedStats, FeedVisibility, Interest }
