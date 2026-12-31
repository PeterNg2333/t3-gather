import type { ArenaFrame } from './arena.dto.ts'
import {
  CELL_COUNT,
  CRATES,
  CRATE_PAIRS,
  LAYOUTS,
  SPAWNS,
  WIDTH,
  DROPS_PER_SIDE,
  STARTER_CRATES,
} from './constants.ts'

type Drop = ArenaFrame['drops'][number]

const mirror = (cell: number) => CELL_COUNT - 1 - cell

const random = (seed: number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value)
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296
  }
}

const shuffle = <T>(items: readonly T[], next: () => number) => {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index--) {
    const swap = Math.floor(next() * (index + 1))
    ;[copy[index], copy[swap]] = [copy[swap], copy[index]]
  }
  return copy
}

const placeDrops = (seed: number, crates = CRATES): Drop[] => {
  const next = random(seed)
  const pairs = crates.filter((cell) => cell < mirror(cell) && !STARTER_CRATES.includes(cell))
  const chosen = [...STARTER_CRATES, ...shuffle(pairs, next)].slice(0, DROPS_PER_SIDE.length)
  const kinds = shuffle(DROPS_PER_SIDE, next)
  return chosen.flatMap((cell, index) => [
    { cell, kind: kinds[index] },
    { cell: mirror(cell), kind: kinds[index] },
  ])
}

const nearSpawn = (cell: number) =>
  SPAWNS.some(
    (spawn) =>
      Math.abs((cell % WIDTH) - (spawn % WIDTH)) <= 1 &&
      Math.abs(Math.floor(cell / WIDTH) - Math.floor(spawn / WIDTH)) <= 1,
  )

const createMap = (seed?: number) => {
  if (seed === undefined) return { layout: 0, crates: [...CRATES], drops: placeDrops(0) }
  const next = random(seed)
  const layout = 1 + Math.floor(next() * (LAYOUTS.length - 1))
  const { tiles } = LAYOUTS[layout]
  const options = [...tiles].flatMap((tile, cell) =>
    cell < mirror(cell) && tile !== '#' && !nearSpawn(cell) && !STARTER_CRATES.includes(cell)
      ? [cell]
      : [],
  )
  const pairs = [...STARTER_CRATES, ...shuffle(options, next)].slice(0, CRATE_PAIRS)
  const crates = pairs.flatMap((cell) => [cell, mirror(cell)])
  return { layout, crates, drops: placeDrops(Math.floor(next() * 2 ** 32), crates) }
}

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]

export { createMap, mirror, newSeed, placeDrops }
