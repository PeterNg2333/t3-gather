import type Phaser from 'phaser'
import type { MoveDirection } from './movement.helper.ts'
import type { InterestChange } from './interest.helper.ts'
import type { AssetRef } from '@/shared/assets/manifest.dto.ts'
import type { SkillShape } from '@/shared/lobby/skill/skill.types.ts'
import type { ArenaFrame } from '@/shared/lobby/arena/arena-life.helper.ts'
import type { AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'
import type { PersonalAppearanceReader } from '@/shared/assets/personal-appearance.reader.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import type {
  LobbyLayout,
  LobbyObject,
  LobbyTileRect,
  LobbyZone,
} from '@/shared/lobby/layout.dto.ts'
import type {
  AvatarPattern,
  AvatarSpec,
  Dispose,
  Facing,
  GridPosition,
  HexColor,
  PortalSpec,
  PositionSample,
  ProjectileKind,
} from '@/shared/types.ts'

type TileKind = 'wall' | 'floor' | 'portal'

type WalkFrame = 0 | 1 | 2

type TileRect = LobbyTileRect
type MapObjectSpec = LobbyObject
type MapZoneSpec = LobbyZone
type TileMapSpec = LobbyLayout

interface MapObject extends LobbyObject {
  solid: boolean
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
  readonly spawnPoints?: readonly GridPosition[]
  readonly portals: readonly Portal[]
  readonly objects: readonly MapObject[]
  readonly zones: readonly MapZoneSpec[]
  isInside(x: number, y: number): boolean
  isWalkable(x: number, y: number): boolean
  tileAt(x: number, y: number): TileKind
  floorAt(x: number, y: number): string | null
  portalAt(x: number, y: number): Portal | null
  objectAt(x: number, y: number): MapObject | null
  step(from: GridPosition, direction: MoveDirection): GridPosition
}

interface MotionState {
  px: number
  py: number
  facing: Facing
  moving: boolean
  frame: WalkFrame
  mount?: PositionSample['mount']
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
  renderer?: 'auto' | 'canvas'
  resizeOnFrame?: boolean
  scenes: Phaser.Types.Scenes.SceneType[]
  label: string
  fps?: 30 | 60
  background?: HexColor
  dom?: boolean
  fixedSize?: { width: number; height: number }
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
  fps?: 30 | 60
  background?: HexColor
  dom?: boolean
  fixedSize?: { width: number; height: number }
  onReady?(handle: PhaserHandle, runtime: TRuntime): void
  onError?(error: Error, runtime: TRuntime): void
}

interface DirectionInputContract {
  direction(): MoveDirection | null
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
  appearanceRef?: AppearanceRef
  heightTiles?: number
  motion: MotionState
  label?: string
  isSelf?: boolean
  online?: boolean
  bubble?: string
  action?: string
  gameActivity?: { gameId: string; description: string }
  arena?: { hp: number; maxHp: number }
  arenaFrame?: ArenaFrame
  deskSign?: { emoji: string; text: string }
  hasCrown?: boolean
}

interface FootVoteOverlay {
  optionA: string
  optionB: string
  countA: number
  countB: number
}

interface ProjectileLaunch {
  ownerId: string
  kind: ProjectileKind
  x: number
  y: number
  angleDeg: number
}

interface SkillAreaMark {
  shape: Exclude<SkillShape, 'self'>
  angleDeg: number
  reachTiles: number
  radiusTiles: number
  durationMs: number
}

interface FxAim {
  target: TilePoint
  area: SkillAreaMark | null
}

interface FxPlayOptions {
  reduced?: boolean
  skipMs?: number
  aim?: FxAim
}

interface LobbySceneConfig {
  world: WorldMap
  theme: LobbyTheme
  fallbackTheme: LobbyTheme
  avatarPresets?: Readonly<Record<string, AvatarVisual>>
  tileSize?: number
  getPersonalAppearance?: () => PersonalAppearanceReader | undefined
  onEntityInterest?(change: InterestChange<string>): void
  onFrame?(deltaMs: number): void
  onThemeApplied?(theme: LobbyTheme): void
  onThemeFallback?(missingItems: string[]): void
  onProjectileHit?(
    entityId: string,
    kind: ProjectileKind,
    direction: GridPosition,
    launch?: ProjectileLaunch,
  ): void
  onPointerDown?(tile: TilePoint, sign?: TilePoint): void
}

export type {
  AvatarDirections,
  AvatarImageMetadata,
  AvatarVisual,
  DirectionInputContract,
  FootVoteOverlay,
  FxAim,
  FxPlayOptions,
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
  SkillAreaMark,
  StepListener,
  TileKind,
  TileMapSpec,
  TilePoint,
  TileRect,
  WalkFrame,
  WorldMap,
}
