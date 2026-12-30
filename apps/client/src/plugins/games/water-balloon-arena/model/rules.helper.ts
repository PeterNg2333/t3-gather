import type { ArenaFrame, Balloon, Move, Player } from './arena.dto.ts'
import { DIRECTIONS, MAX_POWER, STARTING_POWER, LAYOUTS, type PowerUp } from './constants.ts'
import { step } from './grid.helper.ts'

const canPlaceBalloon = (balloons: readonly Balloon[], player: Player) =>
  !balloons.some(({ cell }) => cell === player.cell) &&
  balloons.filter(({ uid }) => uid === player.uid).length < player.power.capacity

const canUpgrade = (player: Player, kind: PowerUp) => player.power[kind] < MAX_POWER[kind]

const splashLine = (
  origin: number,
  direction: Move,
  range: number,
  walls: ReadonlySet<number>,
  stops: (cell: number) => boolean,
) => {
  const line: number[] = []
  let next = step(origin, direction)
  while (next !== null && line.length < range && !walls.has(next)) {
    line.push(next)
    if (stops(next)) break
    next = step(next, direction)
  }
  return line
}

const resolveBursts = (
  balloons: readonly Balloon[],
  { crates, layout }: ArenaFrame,
  time: number,
) => {
  const bursts = new Set(
    balloons.filter((balloon) => balloon.burstsAt <= time).map(({ cell }) => cell),
  )
  const ranges = new Map(balloons.map(({ cell, range }) => [cell, range]))
  const chains = (cell: number) => ranges.has(cell) && !crates.includes(cell)
  const stops = (cell: number) => crates.includes(cell) || ranges.has(cell)
  const splash = new Set<number>()
  for (const origin of bursts) {
    const range = ranges.get(origin) ?? STARTING_POWER.range
    const lines = DIRECTIONS.map((direction) =>
      splashLine(origin, direction, range, LAYOUTS[layout].walls, stops),
    )
    for (const cell of [origin, ...lines.flat()]) splash.add(cell)
    for (const cell of lines.flatMap((line) => line.slice(-1)).filter(chains)) bursts.add(cell)
  }
  return { bursts, splash }
}

export { canPlaceBalloon, canUpgrade, resolveBursts }
