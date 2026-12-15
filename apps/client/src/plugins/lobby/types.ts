import type {
  FootVoteOverlay,
  FxPlayOptions,
  LobbyEntity,
  MotionState,
  ProjectileLaunch,
  TilePoint,
} from '@/engine/types.ts'
import type { CombatLabel } from '@/shared/lobby/skill/combat-text.helper.ts'
import type { StatusBadge } from '@/shared/lobby/skill/skill-status.helper.ts'
import type { EffectSpec } from '@/shared/lobby/fx/fx.types.ts'
import type { SkillEffect, SkillSpec } from '@/shared/lobby/skill/skill.types.ts'
import type { GridPosition, ProjectileKind, Readable } from '@/kernel/sdk.ts'

interface LobbySnapshot {
  motion: MotionState | null
  projectile: ProjectileKind | null
  routeTarget: GridPosition | null
  interaction: string | null
  interfaceId: string | null
  layoutRevision: number
  bindingsRevision: number
  portal: string | null
  portalLabel?: string | null
  frozen: boolean
  wet: boolean
  lastHit: ProjectileKind | null
  hitCount: number
  entities: readonly LobbyEntity[]
  locateUid: string | null
  effects: readonly string[]
  arena: { active: boolean; hp: number; maxHp: number; respawnAt: number }
}

interface LobbyRenderer {
  projectile(launch: ProjectileLaunch): void
  reaction(uid: string, kind: ProjectileKind): void
  damage(uid: string, label: CombatLabel, reduced: boolean): void
  badges(uid: string, badges: readonly StatusBadge[]): void
  effect(spec: EffectSpec, at: TilePoint, options?: FxPlayOptions): boolean
  confetti?(point: TilePoint): void
  floatingBadge?(entityId: string, text: string, color?: string): void
  setFootVoteZones?(active: FootVoteOverlay | null): void
  setPortalBadges?(badges: Readonly<Record<string, string>>): void
}

interface LobbyState extends Readable<LobbySnapshot> {
  selectProjectile(kind: ProjectileKind | null): void
  locate(uid: string): void
}

interface ArenaControls extends Readable<LobbySnapshot> {
  setMaxHp(maxHp: number): void
}

interface SkillCastView extends TilePoint {
  a: number
}

interface SkillPlayOptions {
  reduced: boolean
  skipMs: number
}

interface SkillViewer {
  selfPosition(): TilePoint | null
  playSkill(spec: SkillSpec, cast: SkillCastView, options: SkillPlayOptions): boolean
}

interface SkillArena {
  skillTick(
    attackerUid: string,
    spec: SkillEffect,
    cast: SkillCastView,
    withStatus: boolean,
  ): boolean
  applySelfStatus(spec: SkillEffect): void
}

export type {
  ArenaControls,
  LobbyRenderer,
  LobbySnapshot,
  LobbyState,
  SkillArena,
  SkillCastView,
  SkillPlayOptions,
  SkillViewer,
}
