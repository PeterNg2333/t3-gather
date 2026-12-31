import type { ArenaFrame, Balloon, Controls, Player, Seat } from './arena.dto.ts'
import { createMap } from './drops.helper.ts'
import {
  BALLOON_MS,
  LAYOUTS,
  MATCH_MS,
  MOVE_MS,
  SPAWNS,
  SPLASH_MS,
  SPEED_STEP_MS,
  STARTING_POWER,
  TRAP_MS,
} from './constants.ts'
import { distance, step } from './grid.helper.ts'
import { canPlaceBalloon, canUpgrade, resolveBursts } from './rules.helper.ts'

type Input = ReadonlyMap<string, Controls>

const createFrame = (seats: readonly Seat[], seed?: number): ArenaFrame => ({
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
  ...createMap(seed),
  balloons: [],
  pickups: [],
  splashes: [],
  splashUntil: 0,
  result: null,
})

const movePlayers = (state: ArenaFrame, time: number, input: Input) => {
  const targets = state.players.map((player) => {
    const direction = input.get(player.uid)?.direction
    if (player.status !== 'ready' || !direction || player.nextMoveAt > time) return null
    const target = step(player.cell, direction)
    if (target === null || LAYOUTS[state.layout].walls.has(target) || state.crates.includes(target))
      return null
    if (state.balloons.some((balloon) => balloon.cell === target)) return null
    return state.players.some((other) => other.status !== 'out' && other.cell === target)
      ? null
      : target
  })
  return state.players.map((player, index) => {
    const target = targets[index]
    const direction = input.get(player.uid)?.direction
    const facing = player.status === 'ready' && direction ? direction : player.facing
    if (target !== null && targets.indexOf(target) === targets.lastIndexOf(target)) {
      const delay = MOVE_MS - (player.power.speed - STARTING_POWER.speed) * SPEED_STEP_MS
      return { ...player, facing, cell: target, nextMoveAt: time + delay }
    }
    return facing === player.facing ? player : { ...player, facing }
  })
}

const rescuePlayers = (players: Player[], time: number) =>
  players.map((player): Player => {
    if (player.status !== 'trapped') return player
    const nearby = players.filter(
      (other) => other.status === 'ready' && distance(other.cell, player.cell) === 1,
    )
    if (nearby.some((other) => other.team !== player.team)) return { ...player, status: 'out' }
    if (nearby.length) return { ...player, status: 'ready', trappedUntil: 0 }
    return time >= player.trappedUntil ? { ...player, status: 'out' } : player
  })

const collectPower = (players: Player[], pickups: ArenaFrame['pickups']) => {
  if (!pickups.length) return { players, pickups }
  const onBoard = new Map(pickups.map((pickup) => [pickup.cell, pickup]))
  const upgraded = players.map((player) => {
    const pickup = player.status === 'ready' ? onBoard.get(player.cell) : undefined
    if (!pickup || !canUpgrade(player, pickup.kind)) return player
    onBoard.delete(player.cell)
    const { kind } = pickup
    return { ...player, power: { ...player.power, [kind]: player.power[kind] + 1 } }
  })
  return { players: upgraded, pickups: [...onBoard.values()] }
}

const placeBalloons = (
  current: readonly Balloon[],
  players: Player[],
  input: Input,
  time: number,
) => {
  const balloons = [...current]
  for (const player of players) {
    const placing = player.status === 'ready' && input.get(player.uid)?.place
    if (!placing || !canPlaceBalloon(balloons, player)) continue
    const { uid, cell, power } = player
    balloons.push({ uid, cell, burstsAt: time + BALLOON_MS, range: power.range })
  }
  return balloons
}

const advance = (
  state: ArenaFrame,
  elapsed: number,
  input: Input,
  forfeited: ReadonlySet<string> = new Set(),
): ArenaFrame => {
  if (state.result) return state
  const time = Math.min(MATCH_MS, Math.max(state.elapsed, Math.floor(elapsed)))
  const present = state.players.map((player): Player =>
    forfeited.has(player.uid) ? { ...player, status: 'out' } : player,
  )
  const moved = rescuePlayers(movePlayers({ ...state, players: present }, time, input), time)
  const collected = collectPower(moved, state.pickups)
  const balloons = placeBalloons(state.balloons, collected.players, input, time)
  const { bursts, splash } = resolveBursts(balloons, state, time)
  const revealed = state.drops.filter(({ cell }) => splash.has(cell) && state.crates.includes(cell))
  const players = collected.players.map((player): Player =>
    player.status === 'ready' && splash.has(player.cell)
      ? { ...player, status: 'trapped', trappedUntil: time + TRAP_MS }
      : player,
  )
  const teams = new Set(players.filter((player) => player.status !== 'out').map(({ team }) => team))
  const [remaining] = teams
  const over = teams.size <= 1 || time >= MATCH_MS
  const lingering = time < state.splashUntil ? state.splashes : []
  return {
    layout: state.layout,
    elapsed: time,
    players,
    balloons: balloons.filter(({ cell }) => !bursts.has(cell)),
    crates: state.crates.filter((cell) => !splash.has(cell)),
    pickups: [...collected.pickups, ...revealed],
    drops: state.drops,
    splashes: splash.size ? [...new Set([...lingering, ...splash])] : lingering,
    splashUntil: splash.size ? time + SPLASH_MS : state.splashUntil,
    result: over ? { winner: teams.size === 1 ? remaining : null } : null,
  }
}

export { advance, createFrame }
