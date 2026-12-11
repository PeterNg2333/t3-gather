import type { RoomState, Seat, Team } from './arena.dto.ts'
import { CONNECT_MS, IDLE_MS, MATCH_MS, ROOM_VERSION } from './constants.ts'

type RoomAction =
  | { kind: 'join' }
  | ({ round: number } & (
      | { kind: 'prepare' | 'play' | 'leave' | 'reopen' | 'cancel' }
      | { kind: 'finish'; winner: Team | null; disconnected: string[] }
    ))

const waiting = (now: number, round = 0, players: Seat[] = []): RoomState => ({
  version: ROOM_VERSION,
  phase: 'waiting',
  players,
  updatedAt: now,
  round,
  hostUid: null,
  result: null,
})

const expiredRoom = (room: RoomState, now: number) =>
  now >= room.updatedAt + (room.phase === 'playing' ? MATCH_MS + CONNECT_MS : IDLE_MS)

type Actor = { uid: string; displayName: string; now: number }
type SeatedAction = Exclude<RoomAction, { kind: 'join' }>
type Handler<TKind extends SeatedAction['kind']> = (
  room: RoomState,
  action: Extract<SeatedAction, { kind: TKind }>,
  actor: Actor,
) => RoomState
type Handlers = { [TKind in SeatedAction['kind']]: Handler<TKind> }

const isHost = (room: RoomState, uid: string) => room.hostUid === uid

const joinRoom = (base: RoomState, { uid, displayName, now }: Actor): RoomState => {
  const room = expiredRoom(base, now) ? waiting(now, base.round + 1) : base
  if (room.phase !== 'waiting' || room.players.length >= 4)
    throw new Error('This room is unavailable.')
  if (room.players.some((seat) => seat.uid === uid)) throw new Error('You already joined.')
  const name = displayName.trim().slice(0, 80) || 'Player'
  return { ...room, updatedAt: now, players: [...room.players, { uid, name }] }
}

const prepare: Handler<'prepare'> = (base, _action, { uid, now }) => {
  if (base.phase !== 'waiting' || (base.players.length !== 2 && base.players.length !== 4)) {
    throw new Error('A match needs two or four players.')
  }
  return {
    ...base,
    phase: 'connecting',
    hostUid: uid,
    round: base.round + 1,
    updatedAt: now,
  }
}

const play: Handler<'play'> = (base, _action, { uid, now }) => {
  if (base.phase !== 'connecting' || !isHost(base, uid))
    throw new Error('The room is no longer connecting.')
  return { ...base, phase: 'playing', updatedAt: now }
}

const finish: Handler<'finish'> = (base, action, { uid, now }) => {
  if (base.phase !== 'playing' || !isHost(base, uid)) throw new Error('The match already ended.')
  return {
    ...base,
    phase: 'finished',
    updatedAt: now,
    players: base.players.filter((seat) => !action.disconnected.includes(seat.uid)),
    result: { winner: action.winner, aborted: false },
  }
}

const cancel: Handler<'cancel'> = (base, _action, { uid, now }) => {
  if (base.phase !== 'connecting' && base.phase !== 'playing') throw new Error('No active match.')
  const stillConnecting = base.phase === 'connecting' && now - base.updatedAt < CONNECT_MS
  if (!isHost(base, uid) && stillConnecting) throw new Error('The room is still connecting.')
  return {
    ...base,
    phase: 'finished',
    updatedAt: now,
    result: { winner: null, aborted: true },
  }
}

const reopen: Handler<'reopen'> = (base, _action, { now }) => {
  if (base.phase !== 'finished') throw new Error('Finish the match first.')
  return waiting(now, base.round + 1, base.players)
}

const leave: Handler<'leave'> = (base, _action, { uid, now }) => {
  const players = base.players.filter((seat) => seat.uid !== uid)
  if (!players.length || base.phase === 'connecting') return waiting(now, base.round + 1, players)
  if (base.phase !== 'playing' || !isHost(base, uid)) return { ...base, players }
  return {
    ...base,
    players,
    phase: 'finished',
    updatedAt: now,
    result: { winner: null, aborted: true },
  }
}

const HANDLERS: Handlers = { prepare, play, finish, cancel, reopen, leave }

const changeRoom = (current: RoomState | null, action: RoomAction, actor: Actor): RoomState => {
  const base = current ?? waiting(actor.now)
  if (action.kind === 'join') return { ...joinRoom(base, actor), version: ROOM_VERSION }
  if (base.round !== action.round || !base.players.some((seat) => seat.uid === actor.uid)) {
    throw new Error('Your seat changed. Join the current room to continue.')
  }
  const handle = HANDLERS[action.kind] as Handler<typeof action.kind>
  return { ...handle(base, action as never, actor), version: ROOM_VERSION }
}

export { changeRoom, expiredRoom }
export type { RoomAction }
