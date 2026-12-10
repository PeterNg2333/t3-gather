import type { LinkReason } from '@/shared/types.ts'
import { T3_LINK_CONFIG } from './constants.ts'
import type { LinkStatus } from './types.ts'

const readActivity = (value: unknown, now: number): { active: boolean; at: number } => {
  const activity = value as { active?: unknown; at?: unknown } | null
  if (
    typeof activity?.active !== 'boolean' ||
    typeof activity.at !== 'number' ||
    !Number.isFinite(activity.at) ||
    activity.at < now - T3_LINK_CONFIG.staleMs ||
    activity.at > now + T3_LINK_CONFIG.futureSkewMs
  ) {
    throw new Error('The local T3 activity sample is stale or invalid.')
  }
  return { active: activity.active, at: activity.at }
}

const linkReason = (status: LinkStatus): LinkReason => {
  if (status === 'idle' || status === 'active') return 'ok'
  if (status === 'approval') return 'approval'
  if (status === 'off') return 'off'
  return 'unavailable'
}

export { linkReason, readActivity }
