import * as z from 'zod/mini'
import { AssetRefSchema, ColorSchema } from '@/shared/assets/manifest.dto.ts'
import type { AssetManifest, AssetRef, AssetSource } from '@/shared/assets/manifest.dto.ts'
import { LOBBY_FALLBACK, PROJECTILE_KINDS, SHARED_PATTERNS } from '@/shared/constants.ts'
import type { HexColor, ProjectileKind } from '@/shared/types.ts'
import type { Season } from './seasons.catalog.ts'
import type { LobbyLayout } from './layout.dto.ts'
import type { CharacterActions } from './actions.catalog.ts'
import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'

const TileRefSchema = z.union([AssetRefSchema, z.array(AssetRefSchema).check(z.minLength(1))])
const chunkRect = {
  x: z.number(),
  y: z.number(),
  w: z.number().check(z.positive()),
  h: z.number().check(z.positive()),
}
const ClipRegionSchema = z.strictObject({
  ...chunkRect,
  source: z.optional(z.strictObject(chunkRect)),
  foreground: z.optional(z.boolean()),
  radius: z.optional(z.number().check(z.nonnegative())),
})
const FloorChunkSchema = z.strictObject({
  clip: z.optional(z.array(ClipRegionSchema).check(z.minLength(1))),
  asset: AssetRefSchema,
  x: z.number(),
  y: z.number(),
  w: z.number().check(z.positive()),
  h: z.number().check(z.positive()),
})
const TileSizeSchema = z.int().check(z.positive())
const ZoomSchema = z
  .number()
  .check(z.gte(LOBBY_FALLBACK.zoomRange.min), z.lte(LOBBY_FALLBACK.zoomRange.max))
const WallHeightSchema = z.number().check(z.gte(0), z.lte(3))
const ArtKeySchema = z.string().check(z.regex(SHARED_PATTERNS.assetKey))
const ProjectileKindSchema = z.enum(PROJECTILE_KINDS)
const NameTagSchema = z.strictObject({
  color: ColorSchema,
  background: ColorSchema,
})
const SeasonSchema = z.enum(['spring', 'summer', 'autumn', 'winter'])
const WeatherShapeSchema = z.enum(['dot', 'streak', 'petal', 'leaf', 'spark'])
const AtmosphereSchema = z.strictObject({
  tint: ColorSchema,
  opacity: z.number().check(z.gte(0), z.lte(0.6)),
  pulse: z.optional(z.number().check(z.gte(0), z.lte(0.2))),
})
const WeatherSchema = z.strictObject({
  shape: WeatherShapeSchema,
  density: z.optional(z.int().check(z.gte(1), z.lte(220))),
  windX: z.optional(z.number()),
  fallSpeed: z.optional(z.number()),
  sway: z.optional(z.number().check(z.gte(0), z.lte(0.2))),
  alpha: z.optional(z.number().check(z.gte(0.05), z.lte(1))),
  colors: z.optional(z.array(ColorSchema).check(z.minLength(1))),
  splashColor: z.optional(ColorSchema),
  atmosphere: z.optional(AtmosphereSchema),
})
const FloorContactReactionSchema = z.enum(['wet', 'freeze', 'burn', 'none'])
const FloorEffectSchema = z.strictObject({
  speedMultiplier: z.optional(z.number().check(z.gte(0.3), z.lte(1.5))),
  contactReaction: z.optional(FloorContactReactionSchema),
})
const TerrainThemeSchema = z.strictObject({
  turfColor: z.optional(ColorSchema),
  trailColor: z.optional(ColorSchema),
  waterTint: z.optional(ColorSchema),
  freezeNearshore: z.optional(z.boolean()),
})
const SurfacePaletteSchema = z.strictObject({
  base: ColorSchema,
  shadow: ColorSchema,
  trailWall: z.optional(ColorSchema),
  trailFloor: z.optional(ColorSchema),
  trailRim: z.optional(ColorSchema),
})
const SurfaceFootprintsSchema = z.strictObject({
  enabled: z.optional(z.boolean()),
  color: z.optional(ColorSchema),
  puffColor: z.optional(ColorSchema),
})
const SurfaceCarveSchema = z.strictObject({
  by: z.array(ProjectileKindSchema),
  restoreBy: z.optional(z.array(ProjectileKindSchema)),
  wallColor: z.optional(ColorSchema),
  floorColor: z.optional(ColorSchema),
  puffColor: z.optional(ColorSchema),
  regrowMs: z.optional(z.number().check(z.positive())),
})
const SurfaceSeaIceSchema = z.strictObject({
  enabled: z.optional(z.boolean()),
  color: z.optional(ColorSchema),
  glintColor: z.optional(ColorSchema),
  rockColor: z.optional(ColorSchema),
})
const SurfaceCoverSchema = z.strictObject({
  palette: SurfacePaletteSchema,
  seasons: z.optional(z.array(SeasonSchema).check(z.minLength(1))),
  roadDusting: z.optional(
    z.strictObject({
      opacity: z.optional(z.number().check(z.gte(0), z.lte(1))),
    }),
  ),
  seaIce: z.optional(SurfaceSeaIceSchema),
  footprints: z.optional(SurfaceFootprintsSchema),
  carve: z.optional(SurfaceCarveSchema),
})
const LandmarkLightsSchema = z.strictObject({
  palette: z.array(ColorSchema).check(z.minLength(1)),
  replaceFountainSpray: z.optional(z.boolean()),
  treeAssets: z.optional(z.array(ArtKeySchema)),
})
const SeasonMapSchema = z.strictObject({
  spring: z.optional(SeasonSchema),
  summer: z.optional(SeasonSchema),
  autumn: z.optional(SeasonSchema),
  winter: z.optional(SeasonSchema),
})
const EnvironmentSchema = z.strictObject({
  seasonOverride: z.optional(SeasonSchema),
  seasonMap: z.optional(SeasonMapSchema),
  hideMeadowBlades: z.optional(z.boolean()),
  terrain: z.optional(TerrainThemeSchema),
  surface: z.optional(SurfaceCoverSchema),
  floorEffects: z.optional(z.record(ArtKeySchema, FloorEffectSchema)),
  weather: z.optional(WeatherSchema),
  treeMap: z.optional(z.record(ArtKeySchema, ArtKeySchema)),
  objectTints: z.optional(z.record(ArtKeySchema, ColorSchema)),
  landmarkLights: z.optional(LandmarkLightsSchema),
})
const ProjectileArtSchema = z.strictObject({
  asset: AssetRefSchema,
  impact: z.optional(AssetRefSchema),
  color: ColorSchema,
})
const AvatarArtSchema = z.union([
  AssetRefSchema,
  z.strictObject({
    down: AssetRefSchema,
    up: AssetRefSchema,
    left: AssetRefSchema,
    right: AssetRefSchema,
  }),
])

type TileSlot = (typeof LOBBY_FALLBACK.tileSlots)[number]

interface LobbyNameTagStyle {
  color: HexColor
  background: HexColor
}

type WeatherParticleShape = 'dot' | 'streak' | 'petal' | 'leaf' | 'spark'
type FloorContactReaction = 'wet' | 'freeze' | 'burn' | 'none'

interface LobbyAtmosphere {
  tint: HexColor
  opacity: number
  pulse?: number
}

interface LobbyWeather {
  shape: WeatherParticleShape
  density?: number
  windX?: number
  fallSpeed?: number
  sway?: number
  alpha?: number
  colors?: readonly HexColor[]
  splashColor?: HexColor
  atmosphere?: LobbyAtmosphere
}

interface LobbyFloorEffect {
  speedMultiplier?: number
  contactReaction?: FloorContactReaction
}

interface LobbyTerrainTheme {
  turfColor?: HexColor
  trailColor?: HexColor
  waterTint?: HexColor
  freezeNearshore?: boolean
}

interface LobbySurfacePalette {
  base: HexColor
  shadow: HexColor
  trailWall?: HexColor
  trailFloor?: HexColor
  trailRim?: HexColor
}

interface LobbySurfaceCover {
  palette: LobbySurfacePalette
  seasons?: readonly Season[]
  roadDusting?: { opacity?: number }
  seaIce?: {
    enabled?: boolean
    color?: HexColor
    glintColor?: HexColor
    rockColor?: HexColor
  }
  footprints?: {
    enabled?: boolean
    color?: HexColor
    puffColor?: HexColor
  }
  carve?: {
    by: readonly ProjectileKind[]
    restoreBy?: readonly ProjectileKind[]
    wallColor?: HexColor
    floorColor?: HexColor
    puffColor?: HexColor
    regrowMs?: number
  }
}

interface LobbyLandmarkLights {
  palette: readonly HexColor[]
  replaceFountainSpray?: boolean
  treeAssets?: readonly string[]
}

interface LobbyEnvironment {
  seasonOverride?: Season
  seasonMap?: Partial<Record<Season, Season>>
  hideMeadowBlades?: boolean
  terrain?: LobbyTerrainTheme
  surface?: LobbySurfaceCover
  floorEffects?: Readonly<Record<string, LobbyFloorEffect>>
  weather?: LobbyWeather
  treeMap?: Readonly<Record<string, string>>
  objectTints?: Readonly<Record<string, HexColor>>
  landmarkLights?: LobbyLandmarkLights
}

interface LobbyFloorChunk {
  clip?: readonly z.infer<typeof ClipRegionSchema>[]
  asset: AssetRef
  x: number
  y: number
  w: number
  h: number
}

interface LobbyProjectileArt {
  asset: AssetRef
  impact?: AssetRef
  color: HexColor
}

interface LobbyAvatarDirections {
  down: AssetRef
  up: AssetRef
  left: AssetRef
  right: AssetRef
}

type LobbyAvatarArt = AssetRef | LobbyAvatarDirections

interface LobbyTheme {
  layout?: LobbyLayout
  manifest: AssetManifest
  tileSize: number
  floor: AssetRef | AssetRef[]
  wall: AssetRef | AssetRef[]
  portal: AssetRef
  background?: HexColor
  nameTag?: LobbyNameTagStyle
  floors?: Record<string, AssetRef | AssetRef[]>
  chunks?: readonly LobbyFloorChunk[]
  inheritFallbackChunks?: boolean
  wallFace?: AssetRef
  wallHeight?: number
  objects?: Record<string, AssetRef>
  portals?: Record<string, AssetRef>
  projectiles?: Partial<Record<ProjectileKind, LobbyProjectileArt>>
  avatars?: Record<string, LobbyAvatarArt>
  appearancePackages?: Record<string, AppearanceManifest>
  appearanceAssets?: Record<string, AssetSource>
  avatarActions?: CharacterActions
  environment?: LobbyEnvironment
  zoom?: number
}

interface ResolvedTheme {
  theme: LobbyTheme
  fallbacks: string[]
  problems: string[]
}

export {
  ArtKeySchema,
  AvatarArtSchema,
  EnvironmentSchema,
  FloorChunkSchema,
  NameTagSchema,
  ProjectileArtSchema,
  ProjectileKindSchema,
  TileRefSchema,
  TileSizeSchema,
  ZoomSchema,
  WallHeightSchema,
}
export type {
  FloorContactReaction,
  LobbyAtmosphere,
  LobbyAvatarArt,
  LobbyAvatarDirections,
  LobbyEnvironment,
  LobbyFloorChunk,
  LobbyFloorEffect,
  LobbyLandmarkLights,
  LobbyNameTagStyle,
  LobbyProjectileArt,
  LobbySurfaceCover,
  LobbySurfacePalette,
  LobbyTerrainTheme,
  LobbyTheme,
  LobbyWeather,
  ResolvedTheme,
  TileSlot,
  WeatherParticleShape,
}
