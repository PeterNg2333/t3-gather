import type * as z from 'zod/mini'
import type { Interest } from '@/kernel/ports/feed.port.ts'
import type { Dispose, Uid } from '@/shared/types.ts'

type LiveScope = 'room' | 'global'

interface LiveChannelSpec<TValue> {
  id: string
  schema: z.ZodMiniType<TValue>
  maxChars: number
  minIntervalMs: number
  scope: LiveScope
}

type ReceiveLive<TValue> = (uid: Uid, value: TValue | null) => void

interface LiveChannel<TValue> {
  publish(value: TValue): boolean
  watch(receive: ReceiveLive<TValue>, interest: Interest): Dispose
  close(): Promise<void>
}

interface LiveAddress {
  gameId: string
  roomId: string
  channelId: string
}

type ReceiveLiveRecord = (uid: Uid, record: unknown) => void

interface LiveLine {
  write(payload: string): void
  watch(receive: ReceiveLiveRecord, interest: Interest): Dispose
  close(): Promise<void>
}

interface LivePort {
  open(address: LiveAddress): LiveLine
}

export type {
  Interest,
  LiveAddress,
  LiveChannel,
  LiveChannelSpec,
  LiveLine,
  LivePort,
  LiveScope,
  ReceiveLive,
  ReceiveLiveRecord,
}
