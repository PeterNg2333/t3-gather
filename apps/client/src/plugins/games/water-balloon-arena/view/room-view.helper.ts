import type { SessionView } from '@/plugins/games/water-balloon-arena/session/arena-session.service.ts'
import type {
  ArenaFrame,
  Player,
  RoomState,
} from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import {
  CONNECT_MS,
  MATCH_MS,
  TEAM_NAMES,
} from '@/plugins/games/water-balloon-arena/model/constants.ts'
import { expiredRoom } from '@/plugins/games/water-balloon-arena/model/room.reducer.ts'

type Result = { winner: 0 | 1 | null; aborted?: boolean } | null | undefined

interface RoomViewModel {
  joined: boolean
  playing: boolean
  connecting: boolean
  expired: boolean
  active: boolean
  heading: string
  seconds: number | null
  connectionTimedOut: boolean
  player: Player | undefined
  result: Result
}

interface PracticeViewModel {
  player: Player | undefined
  active: boolean
  heading: string
  status: string
  seconds: number
}

const NO_ROOM = {
  phase: undefined,
  joined: false,
  playing: false,
  connecting: false,
  expired: false,
  inPlay: false,
  connectionTimedOut: false,
  result: null,
}

/* @bypass maintainable/single-use-helper -- Reads every room flag once, so a missing room is handled in one place. */
const roomStatus = (room: RoomState | null, uid: string, clock: number) => {
  if (!room) return NO_ROOM
  const joined = room.players.some((seat) => seat.uid === uid)
  const playing = room.phase === 'playing'
  const connecting = room.phase === 'connecting'
  const expired = expiredRoom(room, clock)
  return {
    phase: room.phase,
    joined,
    playing,
    connecting,
    expired,
    inPlay: joined && playing && !expired,
    connectionTimedOut: connecting && clock >= room.updatedAt + CONNECT_MS,
    result: room.result,
  }
}

/* @bypass maintainable/single-use-helper -- Maps the room phase and result to the visible heading. */
const headingFor = (result: Result, phase: RoomState['phase'] | undefined) => {
  if (result?.aborted) return 'Match ended'
  if (result) return result.winner === null ? 'Draw' : `${TEAM_NAMES[result.winner]} wins`
  if (phase === 'playing') return 'Match in progress'
  if (phase === 'connecting') return 'Connecting players…'
  return 'Ready room'
}

const playingStatus = (
  model: Pick<RoomViewModel, 'result' | 'joined' | 'player'>,
  view: Pick<SessionView, 'connectionError' | 'frame'>,
) => {
  if (model.result) return 'Match complete.'
  if (view.connectionError) return 'Connection lost.'
  if (!model.joined) return 'A match is already running.'
  if (model.player?.status === 'trapped') return 'Trapped. A teammate can free you.'
  if (model.player?.status === 'out') return 'Eliminated.'
  return view.frame ? 'Avoid the splashes.' : 'Waiting for the match host…'
}

const secondsLeft = (frame: ArenaFrame) => Math.max(0, Math.ceil((MATCH_MS - frame.elapsed) / 1000))

const describeRoom = (view: SessionView, uid: string, clock: number): RoomViewModel => {
  const { frame, connectionError } = view
  const { phase, inPlay, ...status } = roomStatus(view.room, uid, clock)
  const result: Result = status.result ?? frame?.result
  const player = frame?.players.find((seat) => seat.uid === uid)
  return {
    ...status,
    result,
    player,
    active: inPlay && player?.status === 'ready' && !connectionError && !result,
    heading: headingFor(result, phase),
    seconds: frame ? secondsLeft(frame) : null,
  }
}

const describePractice = (frame: ArenaFrame, uid: string): PracticeViewModel => {
  const player = frame.players.find((seat) => seat.uid === uid)
  const seconds = secondsLeft(frame)
  const { result } = frame
  if (result) {
    const won = result.winner === player?.team ? 'You win' : 'Computer wins'
    const heading = result.winner === null ? 'Draw' : won
    return { player, seconds, active: false, heading, status: 'Practice match complete.' }
  }
  return {
    player,
    seconds,
    active: player?.status === 'ready',
    heading: 'You vs Computer',
    status:
      player?.status === 'trapped'
        ? 'Trapped. With no teammate to free you, the bubble will burst.'
        : 'Trap the computer, then touch its bubble to win.',
  }
}

export { describePractice, describeRoom, playingStatus }
export type { RoomViewModel }
