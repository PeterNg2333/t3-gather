import { ARENA } from '@/shared/lobby/arena/arena.helper.ts'
import type { SkillSpec } from '@/shared/lobby/skill/skill.types.ts'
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
import type { LobbySnapshot } from '@/plugins/lobby/types.ts'

type ArenaState = LobbySnapshot['arena']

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

  freeze(now: number, durationMs: number, spec?: Pick<SkillSpec, 'stacking' | 'statusIcon'>) {
    if (spec?.stacking === 'ignore' && this.isFrozen(now)) return
    this.frozenUntil = Math.max(this.frozenUntil, now + durationMs)
    if (spec)
      this.freezeBadge = { until: this.frozenUntil, total: durationMs, icon: spec.statusIcon }
  }

  applySelf(spec: SkillSpec, now: number): void {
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

  afflict(spec: SkillSpec, now: number): void {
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

  forgetView(): void {
    this.effectsKey = ''
    this.badgesKey = ''
  }
}

export { ArenaCombat }
export type { ArenaState, CombatView }
