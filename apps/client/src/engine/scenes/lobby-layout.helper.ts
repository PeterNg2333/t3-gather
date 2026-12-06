import type { MapObject, TilePoint, TileRect } from '@/engine/types.ts'
import type { GridPosition } from '@/shared/types.ts'

const LOBBY_LAYOUT = {
  artBasePx: 32,
  wall: { heightTiles: 1.25, capTiles: 0.35 },
  depth: {
    floor: 0,
    zoneArea: 1,
    decorBase: 2,
    decorPerTile: 0.001,
    portals: 3,
    zoneLabels: 4,
    sortBase: 10,
    overlayBias: 0.0004,
    entityBias: 0.001,
    projectileBias: 0.002,
    effectBias: 0.003,
    nameTags: 100_000,
    bubbles: 200_000,
  },
} as const

interface Placement {
  x: number
  y: number
  depth: number
}

const sortDepth = (bottomTiles: number): number => LOBBY_LAYOUT.depth.sortBase + bottomTiles

const artScale = (tileSize: number): number => tileSize / LOBBY_LAYOUT.artBasePx

const tileToWorld = (point: TilePoint, tileSize: number): TilePoint => ({
  x: (point.x + 0.5) * tileSize,
  y: (point.y + 0.5) * tileSize,
})

const worldToTile = (point: TilePoint, tileSize: number): TilePoint => ({
  x: point.x / tileSize - 0.5,
  y: point.y / tileSize - 0.5,
})

const entityPlacement = (point: TilePoint, tileSize: number): Placement => ({
  x: (point.x + 0.5) * tileSize,
  y: (point.y + 1) * tileSize,
  depth: sortDepth(point.y + 1) + LOBBY_LAYOUT.depth.entityBias,
})

const objectPlacement = (object: MapObject, tileSize: number): Placement => {
  const bottomTiles = object.y + object.h
  const worldLayer = object.layer === 'world' || (object.layer !== 'floor' && object.solid)
  return {
    x: (object.x + object.w / 2) * tileSize,
    y: bottomTiles * tileSize,
    depth: worldLayer
      ? sortDepth(bottomTiles)
      : LOBBY_LAYOUT.depth.decorBase + bottomTiles * LOBBY_LAYOUT.depth.decorPerTile,
  }
}

const wallPlacement = (
  x: number,
  y: number,
  tileSize: number,
  height: number = LOBBY_LAYOUT.wall.heightTiles,
) => ({
  x: (x + 0.5) * tileSize,
  y: (y + 1) * tileSize,
  depth: sortDepth(y + 1),
  faceHeight: height * tileSize,
  capHeight: LOBBY_LAYOUT.wall.capTiles * tileSize,
})

const boundingRect = (tiles: readonly GridPosition[]): TileRect => {
  const xs = tiles.map((tile) => tile.x)
  const ys = tiles.map((tile) => tile.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x + 1, h: Math.max(...ys) - y + 1 }
}

export {
  artScale,
  boundingRect,
  entityPlacement,
  LOBBY_LAYOUT,
  objectPlacement,
  sortDepth,
  tileToWorld,
  worldToTile,
  wallPlacement,
}
export type { Placement }
