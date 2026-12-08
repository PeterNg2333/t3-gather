import { clamp } from '@/shared/helpers/index.ts'
import type { SkillStacking, SkillStatus } from './fx.types.ts'

interface TimedStatus {
  amount: number
  until: number
}

interface SkillStatuses {
  shield: TimedStatus | null
  guard: TimedStatus | null
  haste: TimedStatus | null
  slow: TimedStatus | null
  silenceUntil: number
}

const STATUS_SPEED = { min: 0.3, max: 1.5 } as const

const emptyStatuses = (): SkillStatuses => ({
  shield: null,
  guard: null,
  haste: null,
  slow: null,
  silenceUntil: 0,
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
): SkillStatuses => {
  switch (status.type) {
    case 'shield':
    case 'guard':
    case 'haste':
    case 'slow':
      return { ...state, [status.type]: timed(state[status.type], status, stacking, now) }
    case 'silence':
      return stacking === 'ignore' && state.silenceUntil > now
        ? state
        : { ...state, silenceUntil: now + status.durationMs }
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

export { applyStatus, describeStatuses, emptyStatuses, isSilenced, mitigate, speedFactor }
export type { SkillStatuses }
