import type Phaser from 'phaser'
import type { AssetRef } from '@/shared/assets/manifest.dto.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import type {
  AvatarPattern,
  AvatarSpec,
  Dispose,
  Facing,
  GridPosition,
  HexColor,
  PortalSpec,
  ProjectileKind,
} from '@/shared/types.ts'

type TileKind = 'wall' | 'floor' | 'portal'

type WalkFrame = 0 | 1 | 2

interface TileRect {
  x: number
  y: number
  w: number
  h: number
}

interface MapObjectSpec extends TileRect {
  asset: string
  solid?: boolean
}

interface MapObject extends TileRect {
  asset: string
  solid: boolean
}

interface MapZoneSpec extends TileRect {
  label: string
}

interface TileMapSpec {
  rows: readonly string[]
  portals: Readonly<Record<string, PortalSpec>>
  floors?: Readonly<Record<string, string>>
  objects?: readonly MapObjectSpec[]
  zones?: readonly MapZoneSpec[]
}

interface TilePoint {
  x: number
  y: number
}

interface Portal extends PortalSpec {
  tiles: readonly GridPosition[]
}

interface WorldMap {
  readonly width: number
  readonly height: number
  readonly spawn: GridPosition
  readonly portals: readonly Portal[]
  readonly objects: readonly MapObject[]
  readonly zones: readonly MapZoneSpec[]
  isInside(x: number, y: number): boolean
  isWalkable(x: number, y: number): boolean
  tileAt(x: number, y: number): TileKind
  floorAt(x: number, y: number): string | null
  portalAt(x: number, y: number): Portal | null
  step(from: GridPosition, facing: Facing): GridPosition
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

interface AvatarDirections {
  down: AssetRef
  up: AssetRef
  left: AssetRef
  right: AssetRef
}

type AvatarVisual = AssetRef | AvatarDirections

interface AvatarImageMetadata {
  mimeType: string
  byteSize: number
  width: number
  height: number
  frameWidth?: number
  frameHeight?: number
}

interface ResolvedAvatarVisual {
  visual: ResolvedAssetRef
  flipX: boolean
  tintColor: number | null
  pattern: AvatarPattern
}

interface LobbyEntity {
  id: string
  spec: AvatarSpec
  motion: MotionState
  label?: string
  isSelf?: boolean
  online?: boolean
  bubble?: string
}

interface ProjectileLaunch {
  ownerId: string
  kind: ProjectileKind
  x: number
  y: number
  angleDeg: number
}

interface LobbySceneConfig {
  world: WorldMap
  theme: LobbyTheme
  fallbackTheme: LobbyTheme
  avatarPresets?: Readonly<Record<string, AvatarVisual>>
  tileSize?: number
  onFrame?(deltaMs: number): void
  onThemeFallback?(missingItems: string[]): void
  onProjectileHit?(entityId: string, kind: ProjectileKind): void
  onPointerDown?(tile: TilePoint): void
}

export type {
  AvatarDirections,
  AvatarImageMetadata,
  AvatarVisual,
  DirectionInputContract,
  LoadManifestOptions,
  LobbyEntity,
  LobbySceneConfig,
  LocalMotionOptions,
  MapObject,
  MapObjectSpec,
  MapZoneSpec,
  MotionState,
  MountPhaserOptions,
  PhaserHandle,
  PhaserHostOptions,
  Portal,
  ProjectileLaunch,
  RemoteMotionOptions,
  ResolvedAssetRef,
  ResolvedAvatarVisual,
  StepListener,
  TileKind,
  TileMapSpec,
  TilePoint,
  TileRect,
  WalkFrame,
  WorldMap,
}
