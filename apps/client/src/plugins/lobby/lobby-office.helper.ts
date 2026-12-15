import type { LobbyEntity, TilePoint } from '@/engine/types.ts'
import type { Dispose, KernelContext, OfficePoll, OfficeSnapshot } from '@/kernel/sdk.ts'
import { FOOT_VOTE_ZONES } from '@/shared/data/office.dto.ts'
import { formatPomodoroBadge, tallyFootVotes } from '@/shared/helpers/office.helper.ts'
import { LOBBY_CONFIG } from './constants.ts'
import type { LobbyRenderer } from './types.ts'

interface OfficeVisualState {
  stopOffice: Dispose
  snapshot: OfficeSnapshot | null
  activePollId: string | null
  lastFootVoteEmitKey: string | null
  lastFootVoteZoneKey: string | null
  lastFootVoteTally: { countA: number; countB: number }
  lastVoterSides: Map<string, 'A' | 'B'>
  lastPortalBadge: string | null
}

const zoneCenter = (zone: { x: number; y: number; w: number; h: number }): TilePoint => ({
  x: zone.x + Math.floor(zone.w / 2),
  y: zone.y + Math.floor(zone.h / 2),
})

const recordSideSwitches = (
  voters: readonly string[],
  side: 'A' | 'B',
  opposite: 'A' | 'B',
  lastSides: Map<string, 'A' | 'B'>,
  bubbles: Map<string, { text: string; until: number }>,
  now: number,
  switched: Set<string>,
): void => {
  for (const uid of voters) {
    if (lastSides.get(uid) === opposite) {
      bubbles.set(uid, { text: 'Switched sides! 🏃', until: now + LOBBY_CONFIG.bubbleMs })
      switched.add(uid)
    }
    lastSides.set(uid, side)
  }
}

const emitPollWinnerConfetti = (
  tally: { countA: number; countB: number },
  renderer: LobbyRenderer | null,
): void => {
  if (tally.countA > tally.countB) {
    renderer?.confetti?.(zoneCenter(FOOT_VOTE_ZONES.zoneA))
    return
  }
  if (tally.countB > tally.countA) {
    renderer?.confetti?.(zoneCenter(FOOT_VOTE_ZONES.zoneB))
    return
  }
  if (tally.countA > 0) {
    renderer?.confetti?.(zoneCenter(FOOT_VOTE_ZONES.zoneA))
    renderer?.confetti?.(zoneCenter(FOOT_VOTE_ZONES.zoneB))
  }
}

const syncActivePoll = (
  office: OfficeVisualState,
  poll: OfficePoll,
  entities: readonly LobbyEntity[],
  bubbles: Map<string, { text: string; until: number }>,
  ctx: KernelContext,
  renderer: LobbyRenderer | null,
  now: number,
  switched: Set<string>,
): void => {
  if (office.activePollId !== poll.id) {
    office.activePollId = poll.id
    office.lastVoterSides.clear()
    office.lastFootVoteEmitKey = null
  }
  const tally = tallyFootVotes(
    entities.map((entity) => ({
      id: entity.id,
      x: entity.motion.px,
      y: entity.motion.py,
      inGame: Boolean(entity.gameActivity),
    })),
  )
  recordSideSwitches(tally.votersA, 'A', 'B', office.lastVoterSides, bubbles, now, switched)
  recordSideSwitches(tally.votersB, 'B', 'A', office.lastVoterSides, bubbles, now, switched)
  office.lastFootVoteTally = { countA: tally.countA, countB: tally.countB }

  const emitKey = `${poll.id}|${tally.countA}|${tally.countB}|${tally.votersA.join(',')}|${tally.votersB.join(',')}`
  if (emitKey !== office.lastFootVoteEmitKey) {
    office.lastFootVoteEmitKey = emitKey
    ctx.events.emit('office:foot-vote-update', {
      pollId: poll.id,
      countA: tally.countA,
      countB: tally.countB,
      votersA: tally.votersA,
      votersB: tally.votersB,
    })
  }
  const zoneKey = `${poll.id}|${poll.optionA}|${poll.optionB}|${tally.countA}|${tally.countB}`
  if (zoneKey !== office.lastFootVoteZoneKey) {
    office.lastFootVoteZoneKey = zoneKey
    renderer?.setFootVoteZones?.({
      optionA: poll.optionA,
      optionB: poll.optionB,
      countA: tally.countA,
      countB: tally.countB,
    })
  }
}

const clearInactivePoll = (
  office: OfficeVisualState,
  poll: OfficePoll | null,
  renderer: LobbyRenderer | null,
  now: number,
): void => {
  if (office.activePollId !== null) {
    if (poll !== null && poll.id === office.activePollId && poll.endsAt <= now) {
      emitPollWinnerConfetti(office.lastFootVoteTally, renderer)
    }
    office.activePollId = null
    office.lastVoterSides.clear()
    office.lastFootVoteEmitKey = null
    office.lastFootVoteTally = { countA: 0, countB: 0 }
  }
  if (office.lastFootVoteZoneKey !== null) {
    office.lastFootVoteZoneKey = null
    renderer?.setFootVoteZones?.(null)
  }
}

const syncLobbyOfficeVisuals = (params: {
  office: OfficeVisualState
  entities: readonly LobbyEntity[]
  bubbles: Map<string, { text: string; until: number }>
  snapshot: OfficeSnapshot | null
  ctx: KernelContext
  renderer: LobbyRenderer | null
  now: number
}): Set<string> => {
  const { office, entities, bubbles, snapshot, ctx, renderer, now } = params
  const switched = new Set<string>()
  const poll = snapshot?.poll ?? null
  if (poll !== null && poll.endsAt > now) {
    syncActivePoll(office, poll, entities, bubbles, ctx, renderer, now, switched)
  } else {
    clearInactivePoll(office, poll, renderer, now)
  }

  const pomodoro = snapshot?.pomodoro ?? null
  const seatCount = snapshot ? Object.keys(snapshot.pomodoroSeats).length : 0
  const badge = formatPomodoroBadge(pomodoro, seatCount, now)
  if (badge !== office.lastPortalBadge) {
    office.lastPortalBadge = badge
    renderer?.setPortalBadges?.(badge ? { 'tomato-kingdom': badge } : {})
  }
  return switched
}

export { clearInactivePoll, emitPollWinnerConfetti, syncActivePoll, syncLobbyOfficeVisuals }
export type { OfficeVisualState }
