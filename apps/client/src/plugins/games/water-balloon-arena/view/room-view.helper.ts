import type { SessionView } from '@/plugins/games/water-balloon-arena/session/arena-session.service.ts'
import type { ArenaFrame } from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import {
  CONNECT_MS,
  MATCH_MS,
  TEAM_NAMES,
} from '@/plugins/games/water-balloon-arena/model/constants.ts'
import { expiredRoom } from '@/plugins/games/water-balloon-arena/model/room.reducer.ts'

type Player = ArenaFrame['players'][number]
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

const headingFor = (result: Result, phase: string | undefined) => {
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

const secondsLeft = (frame: ArenaFrame | null) =>
  frame ? Math.max(0, Math.ceil((MATCH_MS - frame.elapsed) / 1000)) : null

const describeRoom = (view: SessionView, uid: string, clock: number): RoomViewModel => {
  const { room, frame, connectionError } = view
  const joined = room?.players.some((seat) => seat.uid === uid) ?? false
  const playing = room?.phase === 'playing'
  const connecting = room?.phase === 'connecting'
  const expired = room ? expiredRoom(room, clock) : false
  const result: Result = room?.result ?? frame?.result
  const player = frame?.players.find((seat) => seat.uid === uid)
  const ready = player?.status === 'ready'
  return {
    joined,
    playing,
    connecting,
    expired,
    result,
    player,
    active: joined && playing && ready && !connectionError && !result && !expired,
    heading: headingFor(result, room?.phase),
    seconds: secondsLeft(frame),
    connectionTimedOut: connecting && clock >= (room?.updatedAt ?? 0) + CONNECT_MS,
  }
}

export { describeRoom, playingStatus, secondsLeft }
export type { RoomViewModel }
