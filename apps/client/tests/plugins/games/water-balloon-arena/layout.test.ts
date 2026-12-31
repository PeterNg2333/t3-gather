import { describe, expect, it } from 'vitest'
import { readFrame } from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import { advance, createFrame } from '@/plugins/games/water-balloon-arena/model/arena.reducer.ts'
import {
  CELL_COUNT,
  CRATE_PAIRS,
  LAYOUTS,
  SPAWNS,
  STARTER_CRATES,
  WIDTH,
} from '@/plugins/games/water-balloon-arena/model/constants.ts'
import { mirror } from '@/plugins/games/water-balloon-arena/model/drops.helper.ts'
import { neighbors } from '@/plugins/games/water-balloon-arena/model/grid.helper.ts'

const seats = ['a', 'b', 'c', 'd'].map((uid) => ({ uid, name: uid }))

describe('Coral Cove layouts', () => {
  it('connects the whole board after crates break and mirrors all reefs', () => {
    for (const { tiles, walls } of LAYOUTS) {
      expect(tiles).toHaveLength(CELL_COUNT)
      for (const cell of walls) expect(walls.has(mirror(cell))).toBe(true)
      const seen = new Set([0])
      for (const cell of seen) {
        for (const next of neighbors(cell)) if (!walls.has(next.cell)) seen.add(next.cell)
      }
      expect(seen.size + walls.size).toBe(CELL_COUNT)
    }
  })

  it('varies the board while preserving starter drops, two exits and a safe turn at every spawn', () => {
    const layouts = new Set<number>()
    const boards = new Set<string>()
    for (let seed = 0; seed < 128; seed++) {
      const { layout, crates, drops } = createFrame(seats, seed)
      layouts.add(layout)
      boards.add([...crates].sort((a, b) => a - b).join(','))
      const { walls } = LAYOUTS[layout]
      expect(new Set(crates).size).toBe(CRATE_PAIRS * 2)
      expect(crates.every((cell) => !walls.has(cell) && crates.includes(mirror(cell)))).toBe(true)
      expect(drops).toHaveLength(10)
      expect(drops.every((drop) => crates.includes(drop.cell))).toBe(true)
      for (const starter of STARTER_CRATES) {
        expect(drops.map((drop) => drop.cell)).toEqual(
          expect.arrayContaining([starter, mirror(starter)]),
        )
      }
      for (const spawn of SPAWNS) {
        const across = spawn % WIDTH === 0 ? 1 : -1
        const down = spawn < WIDTH ? WIDTH : -WIDTH
        const blocked = new Set([...walls, ...crates])
        expect(
          [spawn, spawn + across, spawn + down, spawn + across + down].some((cell) =>
            blocked.has(cell),
          ),
        ).toBe(false)
      }
    }
    expect(layouts.size).toBe(LAYOUTS.length - 1)
    expect(boards.size).toBeGreaterThan(layouts.size)
  })

  it('keeps the same board across ticks and packets and handles old or invalid layouts', () => {
    const state = createFrame(seats, 0xffffffff)
    expect(createFrame(seats, 0xffffffff)).toEqual(state)
    const tick = advance(state, 50, new Map())
    expect(tick.layout).toBe(state.layout)
    expect(readFrame(JSON.stringify(tick))).toEqual(tick)
    expect(readFrame(JSON.stringify({ ...tick, layout: undefined }))?.layout).toBe(0)
    for (const layout of [-1, 1.5, LAYOUTS.length])
      expect(readFrame(JSON.stringify({ ...tick, layout }))).toBeNull()
  })

  it('blocks movement and splashes at the selected reef', () => {
    const state = createFrame(seats, 0)
    state.layout = 1
    state.crates = []
    state.players[0].cell = 10
    state.balloons = [{ uid: 'a', cell: 10, burstsAt: 1, range: 3 }]
    const tick = advance(state, 1, new Map([['a', { direction: 'right', place: false }]]))
    expect(tick.players[0].cell).toBe(10)
    expect(tick.splashes).toContain(9)
    expect(tick.splashes).not.toContain(11)
    expect(tick.splashes).not.toContain(12)
  })
})
