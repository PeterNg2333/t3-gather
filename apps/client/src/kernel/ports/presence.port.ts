import type { PresenceLocation, ProjectileShot } from '@/shared/data/presence.dto.ts'
import type { Dispose, PositionSample, Readable, Uid } from '@/shared/types.ts'

interface RosterEntry {
  uid: Uid
  online: boolean
  sessionCount: number
  location: PresenceLocation | null
  lastSeen: number | null
  t3Active?: boolean
}

type Roster = Readonly<Record<Uid, RosterEntry>>

type ReceivePosition = (uid: Uid, sample: PositionSample | null) => void

type ReceiveProjectile = (uid: Uid, shot: ProjectileShot) => void

type ProjectileThrow = Pick<ProjectileShot, 'k' | 'x' | 'y' | 'a'>

interface PresencePort {
  readonly roster: Readable<Roster>
  now(): number
  setLocation(location: PresenceLocation): Promise<void>
  setT3Activity(active: boolean): Promise<void>
  publishPosition(sample: PositionSample): void
  watchPositions(receive: ReceivePosition): Dispose
  throwProjectile(shot: ProjectileThrow): boolean
  watchProjectiles(receive: ReceiveProjectile): Dispose
  setInGame(inGame: boolean): void
}

export type {
  PresencePort,
  ProjectileThrow,
  ReceivePosition,
  ReceiveProjectile,
  Roster,
  RosterEntry,
}
