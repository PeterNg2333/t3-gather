import type { Facing, GridPosition, PortalSpec } from '@/shared/types.ts'

type TileKind = 'wall' | 'floor' | 'portal'

type WalkFrame = 0 | 1 | 2

interface TileMapSpec {
  rows: readonly string[]
  portals: Readonly<Record<string, PortalSpec>>
}

interface Portal extends PortalSpec {
  tiles: readonly GridPosition[]
}

interface MotionState {
  px: number
  py: number
  facing: Facing
  moving: boolean
  frame: WalkFrame
}

interface LocalMotionOptions {
  stepMs?: number
  initialFacing?: Facing
}

interface RemoteMotionOptions {
  speedTilesPerSec?: number
  snapTiles?: number
  walkFrameMs?: number
}

type StepListener = (tile: GridPosition) => void

interface LoadManifestOptions {
  namespace: string
  resolution?: number
}

type ResolvedAssetRef = { texture: string; frame?: string | number } | { animation: string }

interface AssetLoadFailure {
  key: string
  url: string
}

export type {
  AssetLoadFailure,
  LoadManifestOptions,
  LocalMotionOptions,
  MotionState,
  Portal,
  RemoteMotionOptions,
  ResolvedAssetRef,
  StepListener,
  TileKind,
  TileMapSpec,
  WalkFrame,
}
