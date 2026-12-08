import { clamp } from '@/shared/helpers/index.ts'
import type { FxMotif, SkillStacking, SkillStatus } from './fx.types.ts'

interface TimedStatus {
  amount: number
  until: number
}

type BadgeType = 'shield' | 'guard' | 'haste' | 'slow' | 'silence' | 'freeze'

interface StatusMeta {
  icon: FxMotif
  total: number
}

interface SkillStatuses {
  shield: TimedStatus | null
  guard: TimedStatus | null
  haste: TimedStatus | null
  slow: TimedStatus | null
  silenceUntil: number
  meta: Partial<Record<BadgeType, StatusMeta>>
}

const STATUS_SPEED = { min: 0.3, max: 1.5 } as const

const emptyStatuses = (): SkillStatuses => ({
  shield: null,
  guard: null,
  haste: null,
  slow: null,
  silenceUntil: 0,
  meta: {},
})

const active = (status: TimedStatus | null, now: number): status is TimedStatus =>
  status !== null && status.until > now && status.amount > 0

const timed = (
  current: TimedStatus | null,
  status: SkillStatus,
  stacking: SkillStacking,
  now: number,
): TimedStatus | null =>
  stacking === 'ignore' && active(current, now)
    ? current
    : { amount: status.magnitude, until: now + status.durationMs }

const applyStatus = (
  state: SkillStatuses,
  status: SkillStatus,
  stacking: SkillStacking,
  now: number,
  icon: FxMotif = 'none',
): SkillStatuses => {
  const meta = { ...state.meta, [status.type]: { icon, total: status.durationMs } }
  switch (status.type) {
    case 'shield':
    case 'guard':
    case 'haste':
    case 'slow': {
      const next = timed(state[status.type], status, stacking, now)
      return next === state[status.type] ? state : { ...state, [status.type]: next, meta }
    }
    case 'silence':
      return stacking === 'ignore' && state.silenceUntil > now
        ? state
        : { ...state, silenceUntil: now + status.durationMs, meta }
    default:
      return state
  }
}

const mitigate = (
  state: SkillStatuses,
  damage: number,
  now: number,
): { damage: number; state: SkillStatuses } => {
  let remaining = Math.max(0, damage)
  if (active(state.guard, now))
    remaining = Math.round((remaining * (100 - state.guard.amount)) / 100)
  let shield = state.shield
  if (active(shield, now)) {
    const absorbed = Math.min(shield.amount, remaining)
    remaining -= absorbed
    shield = shield.amount - absorbed > 0 ? { ...shield, amount: shield.amount - absorbed } : null
  }
  return { damage: remaining, state: { ...state, shield } }
}

const speedFactor = (state: SkillStatuses, now: number): number =>
  clamp(
    1 +
      (active(state.haste, now) ? state.haste.amount : 0) / 100 -
      (active(state.slow, now) ? state.slow.amount : 0) / 100,
    STATUS_SPEED.min,
    STATUS_SPEED.max,
  )

const isSilenced = (state: SkillStatuses, now: number): boolean => state.silenceUntil > now

const describeStatuses = (state: SkillStatuses, now: number): string[] => {
  const labels: string[] = []
  if (active(state.shield, now)) labels.push(`Shield ${state.shield.amount}`)
  if (active(state.guard, now)) labels.push(`Guard ${state.guard.amount}%`)
  if (active(state.haste, now)) labels.push(`Haste +${state.haste.amount}%`)
  if (active(state.slow, now)) labels.push(`Slow -${state.slow.amount}%`)
  if (isSilenced(state, now)) labels.push('Silenced')
  return labels
}

interface StatusBadge {
  type: BadgeType
  polarity: 'buff' | 'debuff'
  label: string
  icon: FxMotif
  remainingMs: number
  totalMs: number
}

interface FreezeBadge {
  until: number
  total: number
  icon: FxMotif
}

const BADGE_POLARITY: Readonly<Record<BadgeType, StatusBadge['polarity']>> = {
  shield: 'buff',
  guard: 'buff',
  haste: 'buff',
  slow: 'debuff',
  silence: 'debuff',
  freeze: 'debuff',
}

const describeBadges = (
  state: SkillStatuses,
  now: number,
  freeze: FreezeBadge | null = null,
): StatusBadge[] => {
  const badges: StatusBadge[] = []
  const add = (type: BadgeType, label: string, until: number, total: number, icon: FxMotif) => {
    if (until > now)
      badges.push({
        type,
        polarity: BADGE_POLARITY[type],
        label,
        icon,
        remainingMs: until - now,
        totalMs: Math.max(1, total),
      })
  }
  const timedBadge = (
    type: 'shield' | 'guard' | 'haste' | 'slow',
    label: (n: number) => string,
  ) => {
    const status = state[type]
    if (!active(status, now)) return
    const meta = state.meta[type]
    add(
      type,
      label(status.amount),
      status.until,
      meta?.total ?? status.until - now,
      meta?.icon ?? 'none',
    )
  }
  timedBadge('shield', (n) => `Shield ${n}`)
  timedBadge('guard', (n) => `Guard ${n}%`)
  timedBadge('haste', (n) => `Haste +${n}%`)
  timedBadge('slow', (n) => `Slow -${n}%`)
  const silence = state.meta.silence
  add(
    'silence',
    'Silenced',
    state.silenceUntil,
    silence?.total ?? state.silenceUntil - now,
    silence?.icon ?? 'none',
  )
  if (freeze) add('freeze', 'Frozen', freeze.until, freeze.total, freeze.icon)
  return badges
}

export {
  applyStatus,
  describeBadges,
  describeStatuses,
  emptyStatuses,
  isSilenced,
  mitigate,
  speedFactor,
}
export type { BadgeType, FreezeBadge, SkillStatuses, StatusBadge }
