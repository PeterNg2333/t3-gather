import type { RoomState, Seat, Signal, Team } from './arena.dto.ts'
import { CONNECT_MS, IDLE_MS, MATCH_MS } from './constants.ts'

type RoomAction =
  | { kind: 'join' }
  | ({ round: number } & (
      | { kind: 'prepare'; publicKey: string }
      | { kind: 'offer'; publicKey: string; offer: string }
      | { kind: 'answer'; guest: string; answer: string }
      | { kind: 'play' | 'leave' | 'reopen' | 'cancel' }
      | { kind: 'finish'; winner: Team | null; disconnected: string[] }
    ))

const waiting = (now: number, round = 0, players: Seat[] = []): RoomState => ({
  version: 2,
  phase: 'waiting',
  players,
  updatedAt: now,
  round,
  hostUid: null,
  publicKey: null,
  signals: [],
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

/* @bypass maintainable/single-use-helper -- Join is the only action that does not need a seat. */
const joinRoom = (base: RoomState, { uid, displayName, now }: Actor): RoomState => {
  const room = expiredRoom(base, now) ? waiting(now, base.round + 1) : base
  if (room.phase !== 'waiting' || room.players.length >= 4)
    throw new Error('This room is unavailable.')
  if (room.players.some((seat) => seat.uid === uid)) throw new Error('You already joined.')
  const name = displayName.trim().slice(0, 80) || 'Player'
  return { ...room, updatedAt: now, players: [...room.players, { uid, name }] }
}

const prepare: Handler<'prepare'> = (base, action, { uid, now }) => {
  if (base.phase !== 'waiting' || (base.players.length !== 2 && base.players.length !== 4)) {
    throw new Error('A match needs two or four players.')
  }
  return {
    ...base,
    phase: 'connecting',
    hostUid: uid,
    publicKey: action.publicKey,
    round: base.round + 1,
    updatedAt: now,
  }
}

const offer: Handler<'offer'> = (base, action, { uid }) => {
  const duplicate = base.signals.some((signal) => signal.uid === uid)
  if (base.phase !== 'connecting' || isHost(base, uid) || duplicate) {
    throw new Error('The connection offer is no longer needed.')
  }
  const signal: Signal = { uid, publicKey: action.publicKey, offer: action.offer, answer: null }
  return { ...base, signals: [...base.signals, signal] }
}

const answer: Handler<'answer'> = (base, action, { uid }) => {
  const pending = base.signals.some((signal) => signal.uid === action.guest && !signal.answer)
  if (base.phase !== 'connecting' || !isHost(base, uid) || !pending) {
    throw new Error('The connection answer is no longer needed.')
  }
  return {
    ...base,
    signals: base.signals.map((signal) =>
      signal.uid === action.guest ? { ...signal, answer: action.answer } : signal,
    ),
  }
}

const play: Handler<'play'> = (base, _action, { uid, now }) => {
  if (base.phase !== 'connecting' || !isHost(base, uid))
    throw new Error('The room is no longer connecting.')
  const answered = base.signals.every(({ answer }) => answer)
  if (base.signals.length !== base.players.length - 1 || !answered) {
    throw new Error('Wait for the other players to connect.')
  }
  return { ...base, phase: 'playing', signals: [], publicKey: null, updatedAt: now }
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
    signals: [],
    publicKey: null,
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

const HANDLERS: Handlers = { prepare, offer, answer, play, finish, cancel, reopen, leave }

const changeRoom = (current: RoomState | null, action: RoomAction, actor: Actor): RoomState => {
  const base = current ?? waiting(actor.now)
  if (action.kind === 'join') return joinRoom(base, actor)
  if (base.round !== action.round || !base.players.some((seat) => seat.uid === actor.uid)) {
    throw new Error('Your seat changed. Join the current room to continue.')
  }
  const handle = HANDLERS[action.kind] as Handler<typeof action.kind>
  return handle(base, action as never, actor)
}

export { changeRoom, expiredRoom }
export type { RoomAction }
