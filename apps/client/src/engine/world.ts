import type { Facing, GridPosition } from '@/shared/types.ts'
import type { Portal, TileKind, TileMapSpec, WorldMap } from './types.ts'

const WORLD_CONFIG = {
  symbols: {
    wall: '#',
    floor: '.',
    spawn: 'S',
    portalPattern: /^[A-Z]$/,
  },
  facingDeltas: {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
  },
} as const

interface ParseAccumulator {
  spawn: GridPosition | null
  portalTilesBySymbol: Map<string, GridPosition[]>
}

class World implements WorldMap {
  readonly width: number
  readonly height: number
  readonly spawn: GridPosition
  readonly portals: readonly Portal[]

  private readonly grid: readonly (readonly TileKind[])[]
  private readonly portalLookup: ReadonlyMap<string, Portal>

  constructor(spec: TileMapSpec) {
    const { width, height } = this.validateDimensions(spec.rows)
    this.width = width
    this.height = height

    const accumulator: ParseAccumulator = {
      spawn: null,
      portalTilesBySymbol: new Map(),
    }

    this.grid = spec.rows.map((row, rowIndex) => this.parseRow(row, rowIndex, spec, accumulator))

    if (accumulator.spawn === null) {
      throw new Error('World: map must contain exactly one spawn ("S"), found none')
    }

    this.spawn = accumulator.spawn
    const { portals, portalLookup } = this.buildPortalIndex(spec, accumulator.portalTilesBySymbol)
    this.portals = portals
    this.portalLookup = portalLookup
  }

  isInside(x: number, y: number): boolean {
    const isIntegerCoordinate = Number.isInteger(x) && Number.isInteger(y)
    if (!isIntegerCoordinate) {
      return false
    }
    return x >= 0 && x < this.width && y >= 0 && y < this.height
  }

  isWalkable(x: number, y: number): boolean {
    if (!this.isInside(x, y)) {
      return false
    }
    return this.grid[y][x] !== 'wall'
  }

  tileAt(x: number, y: number): TileKind {
    if (!this.isInside(x, y)) {
      return 'wall'
    }
    return this.grid[y][x]
  }

  portalAt(x: number, y: number): Portal | null {
    if (!this.isInside(x, y)) {
      return null
    }
    return this.portalLookup.get(this.toCoordinateKey(x, y)) ?? null
  }

  step(from: GridPosition, facing: Facing): GridPosition {
    const delta = WORLD_CONFIG.facingDeltas[facing]
    const targetX = from.x + delta.x
    const targetY = from.y + delta.y

    if (!this.isWalkable(targetX, targetY)) {
      return from
    }

    return { x: targetX, y: targetY }
  }

  private validateDimensions(rows: readonly string[]): { width: number; height: number } {
    if (rows.length === 0) {
      throw new Error('World: map must contain at least one row')
    }

    const expectedWidth = rows[0].length
    if (expectedWidth === 0) {
      throw new Error('World: row 0 must not be empty')
    }

    for (let rowIndex = 1; rowIndex < rows.length; rowIndex += 1) {
      const actualWidth = rows[rowIndex].length
      if (actualWidth !== expectedWidth) {
        throw new Error(
          `World: uneven row at row ${rowIndex} (expected width ${expectedWidth}, got ${actualWidth})`,
        )
      }
    }

    return { width: expectedWidth, height: rows.length }
  }

  private parseRow(
    row: string,
    rowIndex: number,
    spec: TileMapSpec,
    accumulator: ParseAccumulator,
  ): TileKind[] {
    const tiles: TileKind[] = []

    for (let columnIndex = 0; columnIndex < row.length; columnIndex += 1) {
      const symbol = row[columnIndex]
      tiles.push(this.parseCell(symbol, rowIndex, columnIndex, spec, accumulator))
    }

    return tiles
  }

  private parseCell(
    symbol: string,
    rowIndex: number,
    columnIndex: number,
    spec: TileMapSpec,
    accumulator: ParseAccumulator,
  ): TileKind {
    if (symbol === WORLD_CONFIG.symbols.wall) {
      return 'wall'
    }

    if (symbol === WORLD_CONFIG.symbols.floor) {
      return 'floor'
    }

    if (symbol === WORLD_CONFIG.symbols.spawn) {
      if (accumulator.spawn !== null) {
        throw new Error(`World: duplicate spawn ("S") at row ${rowIndex}, col ${columnIndex}`)
      }
      accumulator.spawn = { x: columnIndex, y: rowIndex }
      return 'floor'
    }

    if (WORLD_CONFIG.symbols.portalPattern.test(symbol)) {
      return this.registerPortalTile(symbol, rowIndex, columnIndex, spec, accumulator)
    }

    throw new Error(`World: unknown character "${symbol}" at row ${rowIndex}, col ${columnIndex}`)
  }

  private registerPortalTile(
    symbol: string,
    rowIndex: number,
    columnIndex: number,
    spec: TileMapSpec,
    accumulator: ParseAccumulator,
  ): TileKind {
    if (!spec.portals[symbol]) {
      throw new Error(
        `World: portal "${symbol}" at row ${rowIndex}, col ${columnIndex} has no entry in portals`,
      )
    }

    let tiles = accumulator.portalTilesBySymbol.get(symbol)
    if (!tiles) {
      tiles = []
      accumulator.portalTilesBySymbol.set(symbol, tiles)
    }
    tiles.push({ x: columnIndex, y: rowIndex })
    return 'portal'
  }

  private buildPortalIndex(
    spec: TileMapSpec,
    portalTilesBySymbol: ReadonlyMap<string, readonly GridPosition[]>,
  ): { portals: Portal[]; portalLookup: Map<string, Portal> } {
    const portals: Portal[] = []
    const portalLookup = new Map<string, Portal>()

    for (const [symbol, tiles] of portalTilesBySymbol.entries()) {
      const portalSpec = spec.portals[symbol]
      const portal: Portal = {
        ...portalSpec,
        tiles,
      }
      portals.push(portal)

      for (const tile of tiles) {
        portalLookup.set(this.toCoordinateKey(tile.x, tile.y), portal)
      }
    }

    return { portals, portalLookup }
  }

  private toCoordinateKey(x: number, y: number): string {
    return `${x},${y}`
  }
}

export { World }
