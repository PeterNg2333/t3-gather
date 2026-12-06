import type { GridPosition, PortalSpec } from '@/shared/types.ts'

type TileKind = 'wall' | 'floor' | 'portal'

interface TileMapSpec {
  rows: readonly string[]
  portals: Readonly<Record<string, PortalSpec>>
}

interface Portal extends PortalSpec {
  tiles: readonly GridPosition[]
}

export type { Portal, TileKind, TileMapSpec }
