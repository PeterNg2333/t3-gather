import type Phaser from 'phaser'
import type { Dispose, Facing, GridPosition, HexColor, PortalSpec } from '@/shared/types.ts'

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

interface PhaserHostOptions {
  scenes: Phaser.Types.Scenes.SceneType[]
  label: string
  background?: HexColor
  dom?: boolean
  onError?(error: Error): void
}

interface PhaserHandle {
  readonly ready: Promise<Phaser.Game>
  readonly error: Error | null
  pause(): void
  resume(): void
  destroy(): void
}

interface MountPhaserOptions<TRuntime> {
  scenes(runtime: TRuntime): Phaser.Types.Scenes.SceneType[]
  label: string
  background?: HexColor
  dom?: boolean
  onReady?(handle: PhaserHandle, runtime: TRuntime): void
  onError?(error: Error, runtime: TRuntime): void
}

interface DirectionInputContract {
  direction(): Facing | null
  onPress(key: string, listener: () => void): Dispose
  destroy(): void
}

export type {
  AssetLoadFailure,
  DirectionInputContract,
  LoadManifestOptions,
  LocalMotionOptions,
  MotionState,
  MountPhaserOptions,
  PhaserHandle,
  PhaserHostOptions,
  Portal,
  RemoteMotionOptions,
  ResolvedAssetRef,
  StepListener,
  TileKind,
  TileMapSpec,
  WalkFrame,
}
