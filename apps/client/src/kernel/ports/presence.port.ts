import type { PresenceLocation } from '@/shared/data/presence.dto.ts'
import type { Dispose, PositionSample, Readable, Uid } from '@/shared/types.ts'

interface RosterEntry {
  uid: Uid
  online: boolean
  sessionCount: number
  location: PresenceLocation | null
  lastSeen: number | null
}

type Roster = Readonly<Record<Uid, RosterEntry>>

type ReceivePosition = (uid: Uid, sample: PositionSample | null) => void

interface PresencePort {
  readonly roster: Readable<Roster>
  now(): number
  setLocation(location: PresenceLocation): Promise<void>
  publishPosition(sample: PositionSample): void
  watchPositions(receive: ReceivePosition): Dispose
  setInGame(inGame: boolean): void
}

export type { PresencePort, ReceivePosition, Roster, RosterEntry }
