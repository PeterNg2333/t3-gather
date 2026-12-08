import type { LobbyEntity, MotionState, ProjectileLaunch, TilePoint } from '@/engine/types.ts'
import type { CombatLabel } from '@/shared/lobby/combat-text.helper.ts'
import type { StatusBadge } from '@/shared/lobby/skill-status.helper.ts'
import type { EffectSpec } from '@/shared/lobby/fx.types.ts'
import type { GridPosition, ProjectileKind, Readable } from '@/kernel/sdk.ts'

interface LobbySnapshot {
  motion: MotionState | null
  projectile: ProjectileKind | null
  routeTarget: GridPosition | null
  interaction: string | null
  layoutRevision: number
  portal: string | null
  frozen: boolean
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
  effect(spec: EffectSpec, at: TilePoint, options?: { reduced?: boolean; skipMs?: number }): boolean
}

interface LobbyState extends Readable<LobbySnapshot> {
  selectProjectile(kind: ProjectileKind | null): void
  locate(uid: string): void
}

export type { LobbyRenderer, LobbySnapshot, LobbyState }
