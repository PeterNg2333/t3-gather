import type {
  PomodoroSeat,
  PomodoroState,
  PresenceLocation,
  Teammate,
  Uid,
  User,
} from '@/kernel/sdk.ts'
import { OFFICE_LIMITS } from '@/shared/data/office.dto.ts'
import type {
  AmbientMode,
  SeatedTeammate,
  SlackAlert,
  TomatoUiState,
} from '@/plugins/games/tomato-kingdom/channel.types.ts'
import { TOMATO_PLUGIN_ID } from '@/plugins/games/tomato-kingdom/constants.ts'

interface TrackedSprinter {
  seatIndex: number
  displayName: string
  unseatedAt: number | null
}

const isInTomatoKingdom = (location: PresenceLocation | null | undefined): boolean =>
  location?.area === 'game' && location.gameId === TOMATO_PLUGIN_ID

const clampMinutes = (minutes: number, min: number, max: number, fallback: number): number => {
  if (!Number.isFinite(minutes)) return fallback
  return Math.max(min, Math.min(max, Math.round(minutes)))
}

const buildTeammateMap = (teammates: readonly Teammate[]): ReadonlyMap<Uid, Teammate> => {
  const map = new Map<Uid, Teammate>()
  for (const teammate of teammates) {
    map.set(teammate.uid, teammate)
  }
  return map
}

const findFirstFreeSeat = (seats: Readonly<Record<string, PomodoroSeat>>): number | null => {
  const taken = new Set(Object.values(seats).map((seat) => seat.seatIndex))
  for (let index = 0; index < OFFICE_LIMITS.pomodoroSeatCount; index += 1) {
    if (!taken.has(index)) return index
  }
  return null
}

const findConflictingSeatRedirect = (
  meUid: Uid,
  seats: Readonly<Record<string, PomodoroSeat>>,
): number | null => {
  const mySeat = seats[meUid]
  if (!mySeat) return null
  const lostTie = Object.entries(seats).some(([uid, seat]) => {
    if (uid === meUid || seat.seatIndex !== mySeat.seatIndex) return false
    if (seat.joinedAt !== mySeat.joinedAt) return seat.joinedAt < mySeat.joinedAt
    return uid.localeCompare(meUid) < 0
  })
  return lostTie ? findFirstFreeSeat(seats) : null
}

const shouldWritePomodoroCompletion = (
  meUid: Uid,
  pomodoro: PomodoroState,
  seats: Readonly<Record<string, PomodoroSeat>>,
  teammateMap: ReadonlyMap<Uid, Teammate>,
): boolean => {
  if (pomodoro.starterUid === meUid) return true
  const starter = teammateMap.get(pomodoro.starterUid)
  const starterPresent = Boolean(
    seats[pomodoro.starterUid] && starter?.online && isInTomatoKingdom(starter.location),
  )
  if (starterPresent) return false
  const seatedSorted = Object.entries(seats)
    .filter(([uid]) => {
      if (uid === meUid) return true
      const mate = teammateMap.get(uid)
      return Boolean(mate?.online && isInTomatoKingdom(mate.location))
    })
    .sort(
      ([uidA, seatA], [uidB, seatB]) =>
        seatA.seatIndex - seatB.seatIndex || uidA.localeCompare(uidB),
    )
  return seatedSorted[0]?.[0] === meUid
}

const buildTomatoUiState = (params: {
  me: User
  now: number
  pomodoro: PomodoroState | null
  seats: Readonly<Record<string, PomodoroSeat>>
  teammateMap: ReadonlyMap<Uid, Teammate>
  ambientMode: AmbientMode
  slackAlerts: readonly SlackAlert[]
}): TomatoUiState => {
  const { me, now, pomodoro, seats, teammateMap, ambientMode, slackAlerts } = params
  const seated: SeatedTeammate[] = Object.entries(seats)
    .map(([uid, seat]) => {
      const isSelf = uid === me.uid
      const teammate = teammateMap.get(uid)
      const tint = isSelf ? me.avatar.tint : teammate?.avatar.tint
      return {
        uid,
        displayName: isSelf ? me.displayName : (teammate?.displayName ?? 'Teammate'),
        seatIndex: seat.seatIndex,
        ...(tint ? { tint } : {}),
        isSelf,
        online: isSelf ? true : (teammate?.online ?? false),
        inKingdom: isSelf ? true : isInTomatoKingdom(teammate?.location),
      }
    })
    .sort((a, b) => a.seatIndex - b.seatIndex || a.uid.localeCompare(b.uid))

  const status = pomodoro?.status ?? 'idle'
  return {
    pomodoro,
    status,
    remainingMs: pomodoro && status !== 'idle' ? Math.max(0, pomodoro.endsAt - now) : 0,
    durationMs: pomodoro?.durationMs ?? 0,
    completedCount: pomodoro?.completedCount ?? 0,
    mySeatIndex: seats[me.uid]?.seatIndex ?? null,
    seated,
    ambientMode,
    slackAlerts: [...slackAlerts],
    synced: true,
  }
}

export {
  buildTeammateMap,
  buildTomatoUiState,
  clampMinutes,
  findConflictingSeatRedirect,
  findFirstFreeSeat,
  isInTomatoKingdom,
  shouldWritePomodoroCompletion,
}
export type { TrackedSprinter }
