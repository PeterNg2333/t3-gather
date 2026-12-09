import { inSkillArea } from '@/engine/skill/skill-area.helper.ts'
import type { ProjectileLaunch, TilePoint } from '@/engine/types.ts'
import { ARENA, canFight, inArena } from '@/shared/lobby/arena/arena.helper.ts'
import { damageLabel } from '@/shared/lobby/skill/combat-text.helper.ts'
import { SKILL_LIMITS } from '@/shared/lobby/skill/skill.constants.ts'
import { castDamageOf } from '@/shared/lobby/skill/skill-balance.helper.ts'
import type { SkillEffect } from '@/shared/lobby/skill/skill.types.ts'
import {
  applyStatus,
  describeBadges,
  describeStatuses,
  emptyStatuses,
  isSilenced,
  mitigate,
  speedFactor,
  type FreezeBadge,
  type SkillStatuses,
  type StatusBadge,
} from '@/shared/lobby/skill/skill-status.helper.ts'
import type { LobbySnapshot, SkillCastView } from '@/plugins/lobby/types.ts'

const HITTING_KINDS: ReadonlySet<SkillEffect['skillKind']> = new Set(['attack', 'debuff'])

type ArenaState = LobbySnapshot['arena']

interface SkillHitOutcome {
  arena: ArenaState
  label: ReturnType<typeof damageLabel>
  knockback?: { direction: TilePoint; magnitude: number }
  reaction?: 'fire' | 'water' | 'snow'
}

interface CombatView {
  effects?: readonly string[]
  badges?: readonly StatusBadge[]
}

class ArenaCombat {
  private statuses: SkillStatuses = emptyStatuses()
  private frozenUntil = 0
  private freezeBadge: FreezeBadge | null = null
  private effectsKey = ''
  private badgesKey = ''
  private castDamage = new WeakMap<SkillCastView, { raw: number; taken: number }>()

  reset(): void {
    this.statuses = emptyStatuses()
    this.frozenUntil = 0
    this.freezeBadge = null
  }

  isFrozen(now: number): boolean {
    return now < this.frozenUntil
  }

  isSilenced(now: number): boolean {
    return isSilenced(this.statuses, now)
  }

  speed(now: number): number {
    return speedFactor(this.statuses, now)
  }

  freeze(now: number, durationMs: number, spec?: Pick<SkillEffect, 'stacking' | 'statusIcon'>) {
    if (spec?.stacking === 'ignore' && this.isFrozen(now)) return
    this.frozenUntil = Math.max(this.frozenUntil, now + durationMs)
    if (spec)
      this.freezeBadge = { until: this.frozenUntil, total: durationMs, icon: spec.statusIcon }
  }

  applySelf(spec: SkillEffect, now: number): void {
    if (spec.skillKind !== 'defence' && spec.skillKind !== 'buff') return
    this.statuses = applyStatus(this.statuses, spec.status, spec.stacking, now, spec.statusIcon)
  }

  absorb(damage: number, now: number): number {
    const mitigated = mitigate(this.statuses, damage, now)
    this.statuses = mitigated.state
    return mitigated.damage
  }

  hurt(arena: ArenaState, damage: number, now: number): ArenaState {
    const hp = Math.max(0, arena.hp - damage)
    if (hp === 0) this.reset()
    return { ...arena, hp, respawnAt: hp === 0 ? now + ARENA.respawnMs : 0 }
  }

  step(arena: ArenaState, active: boolean, now: number): ArenaState {
    if (arena.hp > 0 || now < arena.respawnAt) return { ...arena, active }
    this.reset()
    return { ...arena, active, hp: arena.maxHp, respawnAt: 0 }
  }

  afflict(spec: SkillEffect, now: number): void {
    if (spec.status.type === 'freeze') return this.freeze(now, spec.status.durationMs, spec)
    this.statuses = applyStatus(this.statuses, spec.status, spec.stacking, now, spec.statusIcon)
  }

  view(now: number): CombatView {
    const view: CombatView = {}
    const effects = describeStatuses(this.statuses, now)
    const effectsKey = effects.join('|')
    if (effectsKey !== this.effectsKey) {
      this.effectsKey = effectsKey
      view.effects = effects
    }
    const badges = describeBadges(this.statuses, now, this.freezeBadge)
    const badgesKey = badges
      .map((badge) => `${badge.type}:${badge.icon}:${Math.round(now + badge.remainingMs)}`)
      .join('|')
    if (badgesKey !== this.badgesKey) {
      this.badgesKey = badgesKey
      view.badges = badges
    }
    return view
  }

  private canHitTarget(params: {
    attackerUid: string
    selfUid: string
    attackerArena: { hp: number; maxHp: number } | undefined
    arena: ArenaState
    spec: SkillEffect
    cast: SkillCastView
    here: TilePoint
    isWalkable: (x: number, y: number) => boolean
  }): boolean {
    const { attackerUid, selfUid, attackerArena, arena, spec, cast, here } = params
    if (attackerUid === selfUid || !HITTING_KINDS.has(spec.skillKind)) return false
    if (!arena.active || arena.hp === 0 || !inArena(cast) || !canFight(attackerArena)) return false
    return inSkillArea(spec, cast, cast.a, here, params.isWalkable)
  }

  private reactionOf(element: SkillEffect['element']): SkillHitOutcome['reaction'] {
    return element === 'fire' || element === 'water' || element === 'snow' ? element : undefined
  }

  resolveSkillHit(params: {
    attackerUid: string
    selfUid: string
    attackerArena: { hp: number; maxHp: number } | undefined
    arena: ArenaState
    spec: SkillEffect
    cast: SkillCastView
    here: TilePoint
    withStatus: boolean
    now: number
    isWalkable: (x: number, y: number) => boolean
  }): SkillHitOutcome | null {
    if (!this.canHitTarget(params)) return null
    const { arena, spec, cast, here, withStatus, now } = params
    const damage = this.capPerCast(spec, cast, arena.maxHp, now)
    const label = damageLabel(spec, damage, spec.damage)
    const nextArena = this.hurt(arena, damage, now)
    let knockback: SkillHitOutcome['knockback']
    if (nextArena.hp > 0 && withStatus) {
      if (spec.status.type === 'knockback') {
        knockback = {
          direction: { x: here.x - cast.x, y: here.y - cast.y },
          magnitude: spec.status.magnitude,
        }
      } else this.afflict(spec, now)
    }
    return { arena: nextArena, label, knockback, reaction: this.reactionOf(spec.element) }
  }

  projectileLands(params: {
    self: boolean
    uid: string
    targetInside: boolean
    knockedOut: boolean
    attackerArena: { hp: number; maxHp: number } | undefined
    launch: ProjectileLaunch | undefined
  }): boolean {
    const { self, uid, targetInside, knockedOut, attackerArena, launch } = params
    if (targetInside !== Boolean(launch && inArena(launch))) return false
    if (!targetInside) return true
    if (launch?.ownerId === uid || !canFight(attackerArena)) return false
    return !(self && knockedOut)
  }

  private capPerCast(spec: SkillEffect, cast: SkillCastView, maxHp: number, now: number): number {
    const dealt = this.castDamage.get(cast) ?? { raw: 0, taken: 0 }
    const raw = Math.min(spec.damage, Math.max(0, castDamageOf(spec.skillKind) - dealt.raw))
    const hpCap = Math.max(1, Math.floor(maxHp * SKILL_LIMITS.castHpShareMax))
    const taken = Math.min(this.absorb(raw, now), Math.max(0, hpCap - dealt.taken))
    this.castDamage.set(cast, { raw: dealt.raw + raw, taken: dealt.taken + taken })
    return taken
  }

  forgetView(): void {
    this.effectsKey = ''
    this.badgesKey = ''
  }
}

export { ArenaCombat }
export type { ArenaState, CombatView, SkillHitOutcome }
