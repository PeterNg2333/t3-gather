import { T3_LINK_CONFIG } from './constants.ts'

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

export { readActivity }
