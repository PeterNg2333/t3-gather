import type {
  EffectPointer,
  PresenceLocation,
  ProjectileShot,
  SkillCast,
} from '@/shared/data/presence.dto.ts'
import type { EffectQuota } from '@/shared/lobby/fx/fx-quota.helper.ts'
import type { SkillEffect, SkillVisual } from '@/shared/lobby/skill/skill.types.ts'
import type { Dispose, PositionSample, Readable, Uid } from '@/shared/types.ts'
import type {
  InteractionSession,
  ObjectPresetBinding,
} from '@/shared/lobby/object-interaction.dto.ts'

interface RosterEntry {
  uid: Uid
  online: boolean
  sessionCount: number
  location: PresenceLocation | null
  lastSeen: number | null
  t3Active?: boolean
}

type Roster = Readonly<Record<Uid, RosterEntry>>

interface RosterMember {
  uid: Uid
  updatedAt: number
}

type ReceivePosition = (uid: Uid, sample: PositionSample | null) => void

type ReceiveProjectile = (uid: Uid, shot: ProjectileShot) => void

type ReceiveEffect = (uid: Uid, effect: EffectPointer) => void

type ReceiveQuota = (quota: EffectQuota | null) => void

interface EffectCast {
  spec: unknown
  x: number
  y: number
  clearAfterMs: number
}

type ReceiveSkillCast = (uid: Uid, cast: SkillCast) => void

interface SkillCastInput {
  x: number
  y: number
  a: number
  s: number
  cooldownMs: number
  effect: SkillEffect
  visual: SkillVisual
}

type ProjectileThrow = Pick<ProjectileShot, 'k' | 'x' | 'y' | 'a'>

interface PresencePort {
  readonly roster: Readable<Roster>
  setRosterMembers(members: readonly RosterMember[]): void
  watchStatus(uid: Uid, receive: (entry: RosterEntry | null) => void): Dispose
  now(): number
  setLocation(location: PresenceLocation): Promise<void>
  setT3Activity(active: boolean): Promise<void>
  publishPosition(sample: PositionSample): void
  watchPositions(receive: ReceivePosition): Dispose
  throwProjectile(shot: ProjectileThrow): boolean
  watchProjectiles(receive: ReceiveProjectile): Dispose
  publishEffect(cast: EffectCast, quota: EffectQuota | null): Promise<boolean>
  watchEffects(receive: ReceiveEffect): Dispose
  readEffect(uid: Uid, t: number): Promise<unknown>
  watchEffectQuota(receive: ReceiveQuota): Dispose
  castSkill(cast: SkillCastInput): boolean
  watchSkillCasts(receive: ReceiveSkillCast): Dispose
  readSkillPart(uid: Uid, revision: number, part: 'effect' | 'visual'): Promise<unknown>
  setInGame(inGame: boolean): void
  watchInteractions(
    skinId: string,
    receive: (sessions: Readonly<Record<string, InteractionSession>>) => void,
  ): Dispose
  claimInteraction(
    binding: ObjectPresetBinding,
    anchorId: string,
    phaseId: string,
  ): Promise<InteractionSession | null>
  advanceInteraction(
    skinId: string,
    current: InteractionSession,
    phaseId: string,
    restartClock: boolean,
  ): Promise<InteractionSession | null>
  releaseInteraction(skinId: string, current: InteractionSession): Promise<void>
}

export type {
  EffectCast,
  PresencePort,
  ProjectileThrow,
  SkillCastInput,
  ReceivePosition,
  ReceiveEffect,
  ReceiveProjectile,
  ReceiveQuota,
  ReceiveSkillCast,
  Roster,
  RosterEntry,
  RosterMember,
}
