import type { Readable, SessionPort } from '@/kernel/sdk.ts'
import type { AGENT_CAPABILITIES } from './constants.ts'

type LinkStatus = 'off' | 'connecting' | 'idle' | 'active' | 'approval' | 'unavailable'

type AgentCapability = (typeof AGENT_CAPABILITIES)[number]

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

interface ParsedHostPairingCode {
  readonly code: string
  readonly hostUid: string
  readonly deviceId: string
  readonly displayName: string
  readonly signPub: string
  readonly kxPub: string
  readonly capabilities: readonly AgentCapability[]
  readonly fingerprint: string
  readonly shortFingerprint: string
  readonly relayUrl?: string
  readonly rtdbUrl?: string
}

interface PublishedAgentCard extends ParsedHostPairingCode {
  readonly ownerUid: string
  readonly updatedAt: number
}

interface AgentDirectorySnapshot {
  readonly signedIn: boolean
  readonly myUid: string | null
  readonly cards: readonly PublishedAgentCard[]
  readonly myCard: PublishedAgentCard | null
  readonly loading: boolean
  readonly busy: boolean
  readonly error: string | null
}

export type {
  AgentCapability,
  AgentDirectorySnapshot,
  LinkOptions,
  LinkSnapshot,
  LinkStatus,
  ParsedHostPairingCode,
  PublishedAgentCard,
}
