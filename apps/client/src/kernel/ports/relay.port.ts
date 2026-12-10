import type { Dispose, Uid } from '@/shared/types.ts'

type ReceiveRelay = (from: Uid, message: string | null) => void

interface RelayChannel {
  send(to: Uid, message: string): void
  watch(receive: ReceiveRelay): Dispose
  close(): Promise<void>
}

interface RelayPort {
  open(channelId: string): RelayChannel
}

export type { ReceiveRelay, RelayChannel, RelayPort }
