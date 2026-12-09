import { castDamageOf, tradeOffOf } from './skill-balance.helper.ts'
import { rarityOf } from './skill-budget.helper.ts'
import { SKILL_LIMITS } from './skill.constants.ts'
import type { SkillSpec } from './skill.types.ts'

const seconds = (ms: number): string => `${Math.round(ms / 100) / 10} s`

const SHAPE_TEXT: Readonly<Record<SkillSpec['shape'], (spec: SkillSpec) => string>> = {
  single: (spec) => `Hits one player up to ${spec.rangeTiles} tiles away.`,
  line: (spec) => `Hits everyone in a line up to ${spec.rangeTiles} tiles long.`,
  cone: (spec) => `Hits everyone in a cone up to ${spec.rangeTiles} tiles long.`,
  circle: (spec) =>
    `Hits everyone within ${spec.radiusTiles} tiles of a point up to ${spec.rangeTiles} tiles away.`,
  self: () => 'Affects only you.',
}

const STATUS_TEXT: Readonly<Record<SkillSpec['status']['type'], (spec: SkillSpec) => string>> = {
  none: () => '',
  knockback: (spec) => `Pushes targets back ${spec.status.magnitude} tiles.`,
  shield: (spec) =>
    `Blocks the next ${spec.status.magnitude} damage for ${seconds(spec.status.durationMs)}.`,
  guard: (spec) =>
    `Takes ${spec.status.magnitude}% less damage for ${seconds(spec.status.durationMs)}.`,
  haste: (spec) => `Moves ${spec.status.magnitude}% faster for ${seconds(spec.status.durationMs)}.`,
  slow: (spec) =>
    `Slows targets by ${spec.status.magnitude}% for ${seconds(spec.status.durationMs)}.`,
  freeze: (spec) => `Freezes targets for ${seconds(spec.status.durationMs)}.`,
  silence: (spec) => `Stops targets from casting skills for ${seconds(spec.status.durationMs)}.`,
}

const damageText = (spec: SkillSpec): string => {
  const total = castDamageOf(spec.skillKind)
  if (total === 0) return ''
  const spread = spec.hits > 1 ? ` over ${spec.hits} hits, ${seconds(spec.tickMs)} apart` : ''
  return `Deals ${total} damage${spread}.`
}

const tradeOffText = (spec: SkillSpec): string => {
  const cost = tradeOffOf(spec.status)
  if (cost.slowPct > 0) return `While it lasts you move ${cost.slowPct}% slower.`
  if (cost.exposedPct > 0) return `While it lasts you take ${cost.exposedPct}% more damage.`
  return ''
}

const describeSkill = (spec: SkillSpec): string[] =>
  [
    `${spec.name} · ${rarityOf(spec)} ${spec.element} ${spec.skillKind}`,
    spec.flavor,
    SHAPE_TEXT[spec.shape](spec),
    damageText(spec),
    STATUS_TEXT[spec.status.type](spec),
    tradeOffText(spec),
    `Cooldown ${seconds(spec.cooldownMs)}.`,
    castDamageOf(spec.skillKind) > 0
      ? `In the arena, one cast takes at most ${SKILL_LIMITS.castHpShareMax * 100}% of a player's HP.`
      : '',
  ].filter((line) => line.length > 0)

export { describeSkill }
