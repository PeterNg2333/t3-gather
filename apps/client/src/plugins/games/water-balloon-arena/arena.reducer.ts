import type { ArenaFrame, Move, Seat } from './arena.dto.ts'
import { placeDrops } from './drops.helper.ts'
import {
  BALLOON_MS,
  CRATES,
  DIRECTIONS,
  HEIGHT,
  MATCH_MS,
  MAX_POWER,
  MOVE_MS,
  SPAWNS,
  SPLASH_MS,
  SPEED_STEP_MS,
  STARTING_POWER,
  TRAP_MS,
  WALLS,
  WIDTH,
} from './constants.ts'

type Player = ArenaFrame['players'][number]
type Controls = { direction: Move | null; place: boolean }

const step = (cell: number, direction: Move): number | null => {
  const column = cell % WIDTH
  const row = Math.floor(cell / WIDTH)
  switch (direction) {
    case 'up':
      return row > 0 ? cell - WIDTH : null
    case 'down':
      return row < HEIGHT - 1 ? cell + WIDTH : null
    case 'left':
      return column > 0 ? cell - 1 : null
    case 'right':
      return column < WIDTH - 1 ? cell + 1 : null
  }
}

const createFrame = (seats: readonly Seat[], seed = 0): ArenaFrame => ({
  elapsed: 0,
  players: seats.map((seat, index) => ({
    ...seat,
    cell: SPAWNS[index],
    team: index % 2 === 0 ? 0 : 1,
    status: 'ready',
    facing: 'down',
    nextMoveAt: 0,
    trappedUntil: 0,
    power: { ...STARTING_POWER },
  })),
  crates: [...CRATES],
  balloons: [],
  pickups: [],
  drops: placeDrops(seed),
  splashes: [],
  splashUntil: 0,
  result: null,
})

const movePlayers = (state: ArenaFrame, time: number, input: ReadonlyMap<string, Controls>) => {
  const targets = state.players.map((player) => {
    const direction = input.get(player.uid)?.direction
    if (player.status !== 'ready' || !direction || player.nextMoveAt > time) return null
    const target = step(player.cell, direction)
    if (target === null || WALLS.has(target) || state.crates.includes(target)) return null
    if (state.balloons.some((balloon) => balloon.cell === target)) return null
    return state.players.some((other) => other.status !== 'out' && other.cell === target)
      ? null
      : target
  })
  return state.players.map((player, index) => {
    const target = targets[index]
    const direction = input.get(player.uid)?.direction
    const facing = player.status === 'ready' && direction ? direction : player.facing
    return target !== null && targets.indexOf(target) === targets.lastIndexOf(target)
      ? {
          ...player,
          facing,
          cell: target,
          nextMoveAt: time + MOVE_MS - (player.power.speed - STARTING_POWER.speed) * SPEED_STEP_MS,
        }
      : facing === player.facing
        ? player
        : { ...player, facing }
  })
}

const rescuePlayers = (players: Player[], time: number) =>
  players.map((player): Player => {
    if (player.status !== 'trapped') return player
    const nearby = players.filter(
      (other) =>
        other.status === 'ready' &&
        DIRECTIONS.some((direction) => step(other.cell, direction) === player.cell),
    )
    if (nearby.some((other) => other.team !== player.team)) return { ...player, status: 'out' }
    if (nearby.length) return { ...player, status: 'ready', trappedUntil: 0 }
    return time >= player.trappedUntil ? { ...player, status: 'out' } : player
  })

const burstsAt = (balloons: ArenaFrame['balloons'], crates: readonly number[], time: number) => {
  const bursts = new Set(
    balloons.filter((balloon) => balloon.burstsAt <= time).map(({ cell }) => cell),
  )
  const ranges = new Map(balloons.map(({ cell, range }) => [cell, range]))
  const splash = new Set<number>()
  for (const origin of bursts) {
    splash.add(origin)
    const range = ranges.get(origin) ?? STARTING_POWER.range
    for (const direction of DIRECTIONS) {
      let cell = origin
      for (let distance = 0; distance < range; distance++) {
        const next = step(cell, direction)
        if (next === null || WALLS.has(next)) break
        cell = next
        splash.add(cell)
        if (crates.includes(cell)) break
        if (ranges.has(cell)) {
          bursts.add(cell)
          break
        }
      }
    }
  }
  return { bursts, splash }
}

const collectPower = (players: Player[], pickups: ArenaFrame['pickups']) => {
  if (!pickups.length) return { players, pickups }
  const onBoard = new Map(pickups.map((pickup) => [pickup.cell, pickup]))
  const upgraded = players.map((player) => {
    if (player.status !== 'ready') return player
    const pickup = onBoard.get(player.cell)
    if (!pickup || player.power[pickup.kind] >= MAX_POWER[pickup.kind]) return player
    const { kind } = pickup
    onBoard.delete(player.cell)
    return { ...player, power: { ...player.power, [kind]: player.power[kind] + 1 } }
  })
  return { players: upgraded, pickups: [...onBoard.values()] }
}

const advance = (
  state: ArenaFrame,
  elapsed: number,
  input: ReadonlyMap<string, Controls>,
  forfeited: ReadonlySet<string> = new Set(),
): ArenaFrame => {
  if (state.result) return state
  const time = Math.min(MATCH_MS, Math.max(state.elapsed, Math.floor(elapsed)))
  const present = state.players.map((player): Player =>
    forfeited.has(player.uid) ? { ...player, status: 'out' } : player,
  )
  const moved = rescuePlayers(movePlayers({ ...state, players: present }, time, input), time)
  const collected = collectPower(moved, state.pickups)
  const balloons = [...state.balloons]
  for (const player of collected.players) {
    if (player.status !== 'ready' || !input.get(player.uid)?.place) continue
    if (balloons.some((balloon) => balloon.cell === player.cell)) continue
    if (balloons.filter((balloon) => balloon.uid === player.uid).length >= player.power.capacity)
      continue
    balloons.push({
      uid: player.uid,
      cell: player.cell,
      burstsAt: time + BALLOON_MS,
      range: player.power.range,
    })
  }
  const { bursts, splash } = burstsAt(balloons, state.crates, time)
  const revealed = state.drops.filter(({ cell }) => splash.has(cell) && state.crates.includes(cell))
  const players = collected.players.map((player): Player =>
    player.status === 'ready' && splash.has(player.cell)
      ? { ...player, status: 'trapped', trappedUntil: time + TRAP_MS }
      : player,
  )
  const teams = new Set(players.filter((player) => player.status !== 'out').map(({ team }) => team))
  const [remaining] = teams
  return {
    elapsed: time,
    players,
    balloons: balloons.filter(({ cell }) => !bursts.has(cell)),
    crates: state.crates.filter((cell) => !splash.has(cell)),
    pickups: [...collected.pickups, ...revealed],
    drops: state.drops,
    splashes: splash.size
      ? [...new Set([...(time < state.splashUntil ? state.splashes : []), ...splash])]
      : time < state.splashUntil
        ? state.splashes
        : [],
    splashUntil: splash.size ? time + SPLASH_MS : state.splashUntil,
    result:
      teams.size <= 1 || time >= MATCH_MS ? { winner: teams.size === 1 ? remaining : null } : null,
  }
}

export { advance, burstsAt, createFrame, step }
export type { Controls }
