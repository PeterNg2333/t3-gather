import { PROGRESSION_CONFIG } from '@/plugins/games/qq-farm/model/constants.ts'
import { createSocial } from '@/plugins/games/qq-farm/model/production.catalog.ts'
import { appendLog } from './ledger.helper.ts'
import type { FarmActionHandlers } from './types.ts'

const SOCIAL_HANDLERS: FarmActionHandlers<'join' | 'enter-farm' | 'leave-farm' | 'visit-farm'> = {
  join: () => ({ message: 'Welcome to Farm!', tone: 'info', silent: true }),
  'enter-farm': ({ self, now }) => {
    const social = (self.social ??= createSocial())
    self.log = self.log
      .filter((entry) => entry.at >= now - PROGRESSION_CONFIG.activityLogMaxAgeMs)
      .slice(0, PROGRESSION_CONFIG.maxActivityLogEntries)
    const entrySummary = {
      visitors: Math.max(0, social.visits - social.seenVisits),
      entries: self.log.filter(
        (entry) => entry.at > social.lastSeenAt && entry.actorUid !== self.uid,
      ),
    }
    social.lastSeenAt = Math.max(social.lastSeenAt, now)
    social.seenVisits = social.visits
    return { message: 'Welcome back!', tone: 'info', silent: true, entrySummary }
  },
  'leave-farm': ({ self, now }, { leftAt, seenVisits }) => {
    if (
      !Number.isSafeInteger(leftAt) ||
      leftAt < 0 ||
      !Number.isSafeInteger(seenVisits) ||
      seenVisits < 0
    )
      throw new Error('Invalid farm activity cursor.')
    const social = (self.social ??= createSocial())
    if (leftAt >= social.lastSeenAt) {
      social.lastSeenAt = Math.max(social.lastSeenAt, Math.min(leftAt, now))
      social.seenVisits = Math.min(social.visits, Math.max(social.seenVisits, seenVisits))
    }
    return { message: '', tone: 'info', silent: true }
  },
  'visit-farm': ({ state, self, player, now }, { ownerId }) => {
    const owner = state.players[ownerId]
    if (!owner) throw new Error('This teammate has not opened a farm yet.')
    if (
      ownerId === self.uid ||
      owner.log.some(
        (entry) =>
          entry.kind === 'visit' && entry.actorUid === self.uid && now - entry.at < 5 * 60_000,
      )
    )
      return { message: '', tone: 'info', silent: true }
    const social = (owner.social ??= createSocial())
    social.visits = Math.min(1_000_000_000, social.visits + 1)
    appendLog(owner, now, 'visit', player, `${player.displayName} visited your farm.`)
    return { message: '', tone: 'info', silent: true }
  },
}
export { SOCIAL_HANDLERS }
