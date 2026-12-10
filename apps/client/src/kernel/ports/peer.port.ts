import type { Dispose, Uid } from '@/shared/types.ts'

type PeerRole = 'host' | 'guest'

type PeerVia = 'rtc' | 'relay'

interface PeerRequirement {
  topology: 'star'
  maxPeers: number
}

interface PeerOptions {
  host: Uid
  members: readonly Uid[]
}

interface PeerLink {
  open: boolean
  via: PeerVia | null
}

type ReceivePacket = (from: Uid, packet: unknown) => void

type ReceiveLink = (uid: Uid, link: PeerLink) => void

interface PeerSession {
  readonly role: PeerRole
  readonly remotes: readonly Uid[]
  send(to: Uid, packet: string): void
  broadcast(packet: string, final: boolean): void
  watch(receive: ReceivePacket): Dispose
  watchLinks(receive: ReceiveLink): Dispose
  link(uid: Uid): PeerLink
  close(): Promise<void>
}

export type {
  PeerLink,
  PeerOptions,
  PeerRequirement,
  PeerRole,
  PeerSession,
  PeerVia,
  ReceiveLink,
  ReceivePacket,
}
