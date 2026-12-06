import type { Readable, SessionPort } from '@/kernel/sdk.ts'

type LinkStatus = 'off' | 'connecting' | 'idle' | 'active' | 'approval' | 'unavailable'

interface LinkSnapshot {
  enabled: boolean
  status: LinkStatus
  at: number | null
}

interface LinkOptions {
  session: Readable<SessionPort | null>
  emit(activity: { active: boolean; at: number }): void
  fetch?: typeof fetch
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  now?(): number
  authorize?(): void
}

export type { LinkOptions, LinkSnapshot, LinkStatus }
