import { describe, expect, test } from 'vitest'
import {
  boundingRect,
  entityPlacement,
  objectPlacement,
  tileToWorld,
  worldToTile,
} from '@/engine/scenes/lobby-layout.helper.ts'

const tileSize = 32
const desk = { asset: 'desk-pc', x: 4, y: 2, w: 2, h: 2, solid: true }
const rug = { asset: 'rug', x: 4, y: 5, w: 3, h: 2, solid: false }

describe('lobby layout', () => {
  test('bottom-aligns objects and centres them on their footprint', () => {
    expect(objectPlacement(desk, tileSize)).toMatchObject({ x: 5 * tileSize, y: 4 * tileSize })
    expect(objectPlacement(rug, tileSize)).toMatchObject({ x: 5.5 * tileSize, y: 7 * tileSize })
  })

  test('sorts avatars against solid objects by footprint bottom', () => {
    const deskDepth = objectPlacement(desk, tileSize).depth
    const behindDesk = entityPlacement({ x: 4, y: 1 }, tileSize).depth
    const besideDesk = entityPlacement({ x: 3, y: 3 }, tileSize).depth
    const inFrontOfDesk = entityPlacement({ x: 4, y: 4 }, tileSize).depth

    expect(behindDesk).toBeLessThan(deskDepth)
    expect(besideDesk).toBeGreaterThan(deskDepth)
    expect(inFrontOfDesk).toBeGreaterThan(deskDepth)
  })

  test('keeps walkable decorations under every avatar', () => {
    const rugDepth = objectPlacement(rug, tileSize).depth
    expect(rugDepth).toBeLessThan(entityPlacement({ x: 0, y: 0 }, tileSize).depth)
    expect(rugDepth).toBeGreaterThan(objectPlacement({ ...rug, y: 0 }, tileSize).depth)
  })

  test('walkable tall props occlude by feet when their layer is declared as world', () => {
    const tree = { asset: 'tree', x: 3, y: 4, w: 2, h: 1, solid: false, layer: 'world' as const }
    const treePlacement = objectPlacement(tree, tileSize)
    expect(treePlacement.y).toBe(5 * tileSize)
    expect(entityPlacement({ x: 3, y: 3 }, tileSize).depth).toBeLessThan(treePlacement.depth)
    expect(entityPlacement({ x: 3, y: 5 }, tileSize).depth).toBeGreaterThan(treePlacement.depth)
  })

  test('converts between tile-centre and world coordinates', () => {
    expect(tileToWorld({ x: 2, y: 3 }, tileSize)).toEqual({ x: 80, y: 112 })
    expect(worldToTile({ x: 80, y: 112 }, tileSize)).toEqual({ x: 2, y: 3 })
    expect(worldToTile({ x: 64, y: 96 }, tileSize)).toEqual({ x: 1.5, y: 2.5 })
  })

  test('measures the bounding rectangle of portal tiles', () => {
    const tiles = [
      { x: 11, y: 3 },
      { x: 12, y: 3 },
      { x: 11, y: 4 },
      { x: 12, y: 4 },
    ]
    expect(boundingRect(tiles)).toEqual({ x: 11, y: 3, w: 2, h: 2 })
  })
})
