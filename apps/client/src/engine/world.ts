import type { GridPosition } from '@/shared/types.ts'
import { MOVE_DELTAS, type MoveDirection } from './movement.helper.ts'
import type {
  MapObject,
  MapZoneSpec,
  Portal,
  TileKind,
  TileMapSpec,
  TileRect,
  WorldMap,
} from './types.ts'

const WORLD_CONFIG = {
  symbols: {
    wall: '#',
    floor: '.',
    spawn: 'S',
    portalPattern: /^[A-Z]$/,
  },
  defaultFloorKey: 'floor',
} as const

interface ParseAccumulator {
  spawn: GridPosition | null
  portalTilesBySymbol: Map<string, GridPosition[]>
}

class World implements WorldMap {
  readonly width: number
  readonly height: number
  readonly spawn: GridPosition
  readonly spawnPoints: readonly GridPosition[]
  readonly portals: readonly Portal[]
  readonly objects: readonly MapObject[]
  readonly zones: readonly MapZoneSpec[]

  private readonly rows: readonly string[]
  private readonly floorKeys: Readonly<Record<string, string>>
  private readonly grid: readonly (readonly TileKind[])[]
  private readonly portalLookup: ReadonlyMap<string, Portal>
  private readonly blockedTiles = new Set<string>()

  constructor(spec: TileMapSpec) {
    const { width, height } = this.validateDimensions(spec.rows)
    this.width = width
    this.height = height
    this.rows = spec.rows
    this.floorKeys = this.validateFloors(spec.floors ?? {})

    const accumulator: ParseAccumulator = {
      spawn: null,
      portalTilesBySymbol: new Map(),
    }

    this.grid = spec.rows.map((row, rowIndex) =>
      row
        .split('')
        .map((symbol, columnIndex) =>
          this.parseCell(symbol, rowIndex, columnIndex, spec, accumulator),
        ),
    )

    if (accumulator.spawn === null) {
      throw new Error('World: map must contain exactly one spawn ("S"), found none')
    }

    this.spawn = accumulator.spawn
    const { portals, portalLookup } = this.buildPortalIndex(spec, accumulator.portalTilesBySymbol)
    this.portals = portals
    this.portalLookup = portalLookup

    this.objects = (spec.objects ?? []).map((object, index) => {
      this.assertFootprint(`object ${index} ("${object.asset}")`, object)
      const normalized: MapObject = { ...object, solid: object.solid === true }
      if (normalized.solid) {
        this.blockFootprint(`object ${index} ("${object.asset}")`, normalized)
      }
      return normalized
    })

    this.zones = (spec.zones ?? []).map((zone, index) => {
      this.assertFootprint(`zone ${index} ("${zone.label}")`, zone)
      return { ...zone }
    })
    this.spawnPoints = spec.spawnPoints ?? [this.spawn]
    for (const point of this.spawnPoints) {
      if (!this.isWalkable(point.x, point.y))
        throw new Error('World: spawn points must be walkable.')
    }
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
    return this.grid[y][x] !== 'wall' && !this.blockedTiles.has(this.toCoordinateKey(x, y))
  }

  tileAt(x: number, y: number): TileKind {
    if (!this.isInside(x, y)) {
      return 'wall'
    }
    return this.grid[y][x]
  }

  floorAt(x: number, y: number): string | null {
    if (this.tileAt(x, y) === 'wall') {
      return null
    }
    return this.floorKeys[this.rows[y][x]] ?? WORLD_CONFIG.defaultFloorKey
  }

  portalAt(x: number, y: number): Portal | null {
    if (!this.isInside(x, y)) {
      return null
    }
    return this.portalLookup.get(this.toCoordinateKey(x, y)) ?? null
  }

  objectAt(x: number, y: number): MapObject | null {
    return (
      [...this.objects]
        .reverse()
        .find(
          (object) =>
            x >= object.x && x < object.x + object.w && y >= object.y && y < object.y + object.h,
        ) ?? null
    )
  }

  step(from: GridPosition, direction: MoveDirection): GridPosition {
    const delta = MOVE_DELTAS[direction]
    const targetX = from.x + delta.x
    const targetY = from.y + delta.y

    const clipsCorner =
      delta.x !== 0 &&
      delta.y !== 0 &&
      (!this.isWalkable(targetX, from.y) || !this.isWalkable(from.x, targetY))
    if (clipsCorner || !this.isWalkable(targetX, targetY)) {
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

  private validateFloors(floors: Readonly<Record<string, string>>): Record<string, string> {
    const { symbols } = WORLD_CONFIG
    for (const [symbol, floorKey] of Object.entries(floors)) {
      const isReserved =
        symbol.length !== 1 ||
        symbol === symbols.wall ||
        symbol === symbols.spawn ||
        symbols.portalPattern.test(symbol)
      if (isReserved || floorKey.length === 0) {
        throw new Error(
          `World: floor symbol "${symbol}" must be one character other than "#", "S", or A-Z, mapped to a non-empty key`,
        )
      }
    }
    return { [symbols.floor]: WORLD_CONFIG.defaultFloorKey, ...floors }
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

    if (Object.hasOwn(this.floorKeys, symbol)) {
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
      const portal: Portal = { ...spec.portals[symbol], tiles }
      portals.push(portal)

      for (const tile of tiles) {
        portalLookup.set(this.toCoordinateKey(tile.x, tile.y), portal)
      }
    }

    return { portals, portalLookup }
  }

  private assertFootprint(name: string, rect: TileRect): void {
    const isInteger = [rect.x, rect.y, rect.w, rect.h].every(Number.isInteger)
    const isInside =
      rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= this.width && rect.y + rect.h <= this.height
    if (!isInteger || rect.w < 1 || rect.h < 1 || !isInside) {
      throw new Error(
        `World: ${name} needs a whole-tile footprint inside the ${this.width}x${this.height} map`,
      )
    }
  }

  private blockFootprint(name: string, rect: TileRect): void {
    for (let index = 0; index < rect.w * rect.h; index += 1) {
      const x = rect.x + (index % rect.w)
      const y = rect.y + Math.floor(index / rect.w)
      const coversEntry = (x === this.spawn.x && y === this.spawn.y) || this.portalAt(x, y)
      if (coversEntry) {
        throw new Error(`World: solid ${name} covers the spawn or a portal at ${x},${y}`)
      }
      this.blockedTiles.add(this.toCoordinateKey(x, y))
    }
  }

  private toCoordinateKey(x: number, y: number): string {
    return `${x},${y}`
  }
}

export { World }
