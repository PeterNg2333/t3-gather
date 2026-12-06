import { describe, expect, test } from 'vitest'
import type { TileMapSpec } from '@/engine/types.ts'
import { World } from '@/engine/world.ts'

const sampleSpec: TileMapSpec = {
  rows: ['######', '#S..A#', '#.B.A#', '######'],
  portals: {
    A: { id: 'qq-farm', label: 'QQ Farm' },
    B: { id: 'gomoku', label: 'Gomoku' },
  },
}

describe('World', () => {
  test('parses dimensions, spawn, tiles, and multi-tile portals', () => {
    const world = new World(sampleSpec)

    expect(world.width).toBe(6)
    expect(world.height).toBe(4)
    expect(world.spawn).toEqual({ x: 1, y: 1 })

    expect(world.tileAt(0, 0)).toBe('wall')
    expect(world.tileAt(1, 1)).toBe('floor')
    expect(world.tileAt(2, 1)).toBe('floor')
    expect(world.tileAt(4, 1)).toBe('portal')
    expect(world.tileAt(4, 2)).toBe('portal')
    expect(world.tileAt(2, 2)).toBe('portal')

    expect(world.portals).toEqual([
      {
        id: 'qq-farm',
        label: 'QQ Farm',
        tiles: [
          { x: 4, y: 1 },
          { x: 4, y: 2 },
        ],
      },
      {
        id: 'gomoku',
        label: 'Gomoku',
        tiles: [{ x: 2, y: 2 }],
      },
    ])

    expect(world.portalAt(4, 1)).toBe(world.portalAt(4, 2))
    expect(world.portalAt(4, 1)?.id).toBe('qq-farm')
    expect(world.portalAt(2, 2)?.id).toBe('gomoku')
    expect(world.portalAt(1, 1)).toBeNull()
  })

  test('treats out-of-bounds and non-integer coordinates as non-walkable walls', () => {
    const world = new World(sampleSpec)

    expect(world.isInside(-1, 0)).toBe(false)
    expect(world.isInside(6, 1)).toBe(false)
    expect(world.isInside(1, 4)).toBe(false)
    expect(world.isInside(1.5, 1)).toBe(false)

    expect(world.isWalkable(-1, 1)).toBe(false)
    expect(world.isWalkable(0, 0)).toBe(false)
    expect(world.isWalkable(1, 1)).toBe(true)
    expect(world.isWalkable(4, 1)).toBe(true)

    expect(world.tileAt(-1, -1)).toBe('wall')
    expect(world.tileAt(10, 10)).toBe('wall')
    expect(world.portalAt(-1, 1)).toBeNull()
    expect(world.portalAt(1.5, 1)).toBeNull()
  })

  test('steps into walkable floor and portal tiles and stops at walls or map edges', () => {
    const world = new World({
      rows: ['S.A', '.#.'],
      portals: { A: { id: 'farm', label: 'Farm' } },
    })

    expect(world.step({ x: 0, y: 0 }, 'right')).toEqual({ x: 1, y: 0 })
    expect(world.step({ x: 1, y: 0 }, 'right')).toEqual({ x: 2, y: 0 })
    expect(world.step({ x: 2, y: 0 }, 'down')).toEqual({ x: 2, y: 1 })
    expect(world.step({ x: 2, y: 1 }, 'up')).toEqual({ x: 2, y: 0 })
    expect(world.step({ x: 1, y: 0 }, 'left')).toEqual({ x: 0, y: 0 })

    expect(world.step({ x: 1, y: 0 }, 'down')).toEqual({ x: 1, y: 0 })
    expect(world.step({ x: 0, y: 0 }, 'left')).toEqual({ x: 0, y: 0 })
    expect(world.step({ x: 0, y: 0 }, 'up')).toEqual({ x: 0, y: 0 })
    expect(world.step({ x: 2, y: 0 }, 'right')).toEqual({ x: 2, y: 0 })
  })

  test('rejects invalid maps with clear row and column details', () => {
    expect(() => new World({ rows: [], portals: {} })).toThrow(/at least one row/)
    expect(() => new World({ rows: [''], portals: {} })).toThrow(/row 0 must not be empty/)
    expect(() => new World({ rows: ['###', '#S'], portals: {} })).toThrow(/uneven row at row 1/)
    expect(() => new World({ rows: ['###', '#.#', '###'], portals: {} })).toThrow(/found none/)
    expect(() => new World({ rows: ['#S#', '#S#'], portals: {} })).toThrow(
      /duplicate spawn.*row 1, col 1/,
    )
    expect(() => new World({ rows: ['#SA#'], portals: {} })).toThrow(
      /portal "A" at row 0, col 2 has no entry in portals/,
    )
    expect(() => new World({ rows: ['#S?#'], portals: {} })).toThrow(
      /unknown character "\?" at row 0, col 2/,
    )
    expect(() => new World({ rows: ['#Sa#'], portals: {} })).toThrow(
      /unknown character "a" at row 0, col 2/,
    )
  })

  test('maps floor characters to floor keys and keeps walls and portals', () => {
    const world = new World({
      rows: ['#####', '#cS,#', '#.A.#', '#####'],
      portals: { A: { id: 'farm', label: 'Farm' } },
      floors: { c: 'carpet', ',': 'grass' },
    })

    expect(world.floorAt(1, 1)).toBe('carpet')
    expect(world.floorAt(3, 1)).toBe('grass')
    expect(world.floorAt(2, 1)).toBe('floor')
    expect(world.floorAt(1, 2)).toBe('floor')
    expect(world.floorAt(2, 2)).toBe('floor')
    expect(world.floorAt(0, 0)).toBeNull()
    expect(world.floorAt(9, 9)).toBeNull()
    expect(world.isWalkable(1, 1)).toBe(true)
  })

  test('blocks walking on solid object footprints only', () => {
    const world = new World({
      rows: ['######', '#S...#', '#....#', '######'],
      portals: {},
      objects: [
        { asset: 'desk-pc', x: 2, y: 1, w: 2, h: 1, solid: true },
        { asset: 'rug', x: 1, y: 2, w: 3, h: 1 },
      ],
      zones: [{ label: 'Product team', x: 1, y: 1, w: 4, h: 2 }],
    })

    expect(world.isWalkable(2, 1)).toBe(false)
    expect(world.isWalkable(3, 1)).toBe(false)
    expect(world.isWalkable(4, 1)).toBe(true)
    expect(world.isWalkable(2, 2)).toBe(true)
    expect(world.tileAt(2, 1)).toBe('floor')
    expect(world.step({ x: 1, y: 1 }, 'right')).toEqual({ x: 1, y: 1 })
    expect(world.objects.map((object) => object.solid)).toEqual([true, false])
    expect(world.zones).toEqual([{ label: 'Product team', x: 1, y: 1, w: 4, h: 2 }])
  })

  test('rejects reserved floor symbols, out-of-map footprints, and blocked entries', () => {
    const rows = ['#####', '#S.A#', '#####']
    const portals = { A: { id: 'farm', label: 'Farm' } }

    expect(() => new World({ rows, portals, floors: { S: 'carpet' } })).toThrow(/floor symbol "S"/)
    expect(() => new World({ rows, portals, floors: { B: 'carpet' } })).toThrow(/floor symbol "B"/)
    expect(
      () => new World({ rows, portals, objects: [{ asset: 'sofa', x: 3, y: 1, w: 3, h: 1 }] }),
    ).toThrow(/object 0 \("sofa"\) needs a whole-tile footprint inside the 5x3 map/)
    expect(
      () => new World({ rows, portals, zones: [{ label: 'Hall', x: 0, y: 0, w: 1.5, h: 1 }] }),
    ).toThrow(/zone 0 \("Hall"\)/)
    expect(
      () =>
        new World({
          rows,
          portals,
          objects: [{ asset: 'desk', x: 1, y: 1, w: 1, h: 1, solid: true }],
        }),
    ).toThrow(/covers the spawn or a portal at 1,1/)
    expect(
      () =>
        new World({
          rows,
          portals,
          objects: [{ asset: 'desk', x: 3, y: 1, w: 1, h: 1, solid: true }],
        }),
    ).toThrow(/covers the spawn or a portal at 3,1/)
  })
})
