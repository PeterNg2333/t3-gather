import type { MatchRules, Shot } from './billiards.types.ts'
import { CUE, DEFAULT_RULES, DIFFICULTY_POCKET_SCALE, ROOM_DOC } from './constants.ts'
import { clampElevation, clampTip } from './cue.helper.ts'
import { analyzeCueClearance } from './obstruction.helper.ts'
import { readOutcome, readPocketMap } from './outcome.helper.ts'
import { toCompactBalls } from './rack.helper.ts'
import { packGame, unpackGame, type BilliardsRoomState, type RoomSeat } from './room.dto.ts'
import { applyShot, callPocket, newGame, nextRack, placeCue, type Seat } from './rules.reducer.ts'
import { simulateShot } from './simulate.helper.ts'

interface Actor {
  uid: string
  name: string
}

const cleanName = (name: string): string => {
  const trimmed = name.trim()
  return (trimmed || 'Player').slice(0, ROOM_DOC.maxPlayerName)
}

const emptyRoom = (now: number): BilliardsRoomState => ({
  status: 'lobby',
  hostUid: '',
  seats: [null, null],
  rules: { ...DEFAULT_RULES },
  game: null,
  lastShot: null,
  updatedAt: now,
})

const ensureRoom = (current: BilliardsRoomState | null, now: number): BilliardsRoomState =>
  current ?? emptyRoom(now)

const seatOf = (room: BilliardsRoomState, uid: string): Seat | null => {
  if (room.seats[0]?.uid === uid) return 0
  if (room.seats[1]?.uid === uid) return 1
  return null
}

const sanitizeShot = (shot: Shot, minElevation = 0): Shot => {
  const length = Math.hypot(shot.dirX, shot.dirY)
  const dirX = length > 1e-6 ? shot.dirX / length : 1
  const dirY = length > 1e-6 ? shot.dirY / length : 0
  const speed = Math.min(CUE.maxSpeed, Math.max(0, Number.isFinite(shot.speed) ? shot.speed : 0))
  const [side, vertical] = clampTip(
    Number.isFinite(shot.side) ? shot.side : 0,
    Number.isFinite(shot.vertical) ? shot.vertical : 0,
  )
  const elevation = Math.max(minElevation, clampElevation(shot.elevation))
  return { dirX, dirY, speed, side, vertical, elevation }
}

const sitAtTable = (
  current: BilliardsRoomState | null,
  actor: Actor,
  seat: Seat,
  now: number,
): BilliardsRoomState => {
  const room = ensureRoom(current, now)
  if (room.status === 'playing') return room
  const occupant = room.seats[seat]
  if (occupant && occupant.uid !== actor.uid) return room
  const seats: [RoomSeat | null, RoomSeat | null] = [room.seats[0], room.seats[1]]
  const existing = seatOf(room, actor.uid)
  if (existing !== null) seats[existing] = null
  seats[seat] = { uid: actor.uid, name: cleanName(actor.name) }
  const hostUid =
    room.hostUid && seats.some((item) => item?.uid === room.hostUid) ? room.hostUid : actor.uid
  return { ...room, seats, hostUid, updatedAt: now }
}

const leaveTable = (
  current: BilliardsRoomState | null,
  uid: string,
  now: number,
): BilliardsRoomState | null => {
  if (!current) return null
  const seat = seatOf(current, uid)
  if (seat === null) return current
  const seats: [RoomSeat | null, RoomSeat | null] = [current.seats[0], current.seats[1]]
  seats[seat] = null
  const remaining = seats[0] ?? seats[1]
  if (!remaining) return null
  const hostUid = current.hostUid === uid ? remaining.uid : current.hostUid
  const status = current.status === 'playing' ? 'lobby' : current.status
  return {
    ...current,
    status,
    hostUid,
    seats,
    game: status === 'lobby' ? null : current.game,
    lastShot: status === 'lobby' ? null : current.lastShot,
    updatedAt: now,
  }
}

const updateRoomRules = (
  current: BilliardsRoomState | null,
  uid: string,
  patch: Partial<MatchRules>,
  now: number,
): BilliardsRoomState | null => {
  if (!current) return null
  if (current.hostUid !== uid || current.status === 'playing') return current
  return { ...current, rules: { ...current.rules, ...patch }, updatedAt: now }
}

const startOnlineMatch = (
  current: BilliardsRoomState | null,
  uid: string,
  now: number,
): BilliardsRoomState | null => {
  if (!current) return null
  if (current.hostUid !== uid || current.status === 'playing') return current
  const [first, second] = current.seats
  if (!first || !second) return current
  const started = newGame('duel', [first.name, second.name], current.rules)
  return {
    ...current,
    status: 'playing',
    game: packGame(started),
    lastShot: null,
    updatedAt: now,
  }
}

const takeOnlineShot = (
  current: BilliardsRoomState | null,
  uid: string,
  rawShot: Shot,
  now: number,
): BilliardsRoomState | null => {
  if (!current || current.status !== 'playing' || !current.game) return current
  const seat = seatOf(current, uid)
  if (seat === null || current.game.turn !== seat || current.game.phase !== 'aiming') return current
  const game = unpackGame(current.game)
  const aimLen = Math.hypot(rawShot.dirX, rawShot.dirY)
  const aim =
    aimLen > 1e-6 ? { x: rawShot.dirX / aimLen, y: rawShot.dirY / aimLen } : { x: 1, y: 0 }
  const clearance = analyzeCueClearance(game.balls, aim)
  const shot = sanitizeShot(rawShot, clearance.minElevation)
  const startBalls = toCompactBalls(game.balls)
  const pocketScale = DIFFICULTY_POCKET_SCALE[game.rules.difficulty]
  const simulated = simulateShot(game.balls, shot, { recordFrames: false, pocketScale })
  const outcome = readOutcome(simulated.events)
  const pocketMap = readPocketMap(simulated.events)
  const next = applyShot(game, simulated.final, outcome, pocketMap)
  const seq = (current.lastShot?.seq ?? 0) + 1
  return {
    ...current,
    status: next.phase === 'over' ? 'finished' : 'playing',
    game: packGame(next),
    lastShot: {
      seq,
      shooterUid: uid,
      shot,
      startBalls,
      calledPocket: game.calledPocket,
    },
    updatedAt: now,
  }
}

const placeOnlineCue = (
  current: BilliardsRoomState | null,
  uid: string,
  x: number,
  y: number,
  now: number,
): BilliardsRoomState | null => {
  if (!current || current.status !== 'playing' || !current.game) return current
  const seat = seatOf(current, uid)
  if (seat === null || current.game.turn !== seat || current.game.phase !== 'placing')
    return current
  const game = unpackGame(current.game)
  const next = placeCue(game, x, y)
  if (next === game) return current
  return { ...current, game: packGame(next), updatedAt: now }
}

const selectOnlinePocket = (
  current: BilliardsRoomState | null,
  uid: string,
  pocketId: number,
  now: number,
): BilliardsRoomState | null => {
  if (!current || current.status !== 'playing' || !current.game) return current
  const seat = seatOf(current, uid)
  if (seat === null || current.game.turn !== seat) return current
  const game = unpackGame(current.game)
  const next = callPocket(game, pocketId)
  if (next === game) return current
  return { ...current, game: packGame(next), updatedAt: now }
}

const advanceOnlineRack = (
  current: BilliardsRoomState | null,
  uid: string,
  now: number,
): BilliardsRoomState | null => {
  if (!current || current.status !== 'playing' || !current.game) return current
  if (seatOf(current, uid) === null || current.game.phase !== 'rack-over') return current
  const next = nextRack(unpackGame(current.game))
  return { ...current, game: packGame(next), lastShot: null, updatedAt: now }
}

const returnToLobby = (
  current: BilliardsRoomState | null,
  uid: string,
  now: number,
): BilliardsRoomState | null => {
  if (!current) return null
  if (current.hostUid !== uid && seatOf(current, uid) === null) return current
  return { ...current, status: 'lobby', game: null, lastShot: null, updatedAt: now }
}

export {
  advanceOnlineRack,
  emptyRoom,
  leaveTable,
  placeOnlineCue,
  returnToLobby,
  seatOf,
  selectOnlinePocket,
  sitAtTable,
  startOnlineMatch,
  takeOnlineShot,
  updateRoomRules,
}
export type { Actor }
