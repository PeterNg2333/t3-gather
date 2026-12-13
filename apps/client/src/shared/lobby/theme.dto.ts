import * as z from 'zod/mini'
import { AssetRefSchema, ColorSchema } from '@/shared/assets/manifest.dto.ts'
import type { AssetManifest, AssetRef, AssetSource } from '@/shared/assets/manifest.dto.ts'
import { LOBBY_FALLBACK, PROJECTILE_KINDS, SHARED_PATTERNS } from '@/shared/constants.ts'
import type { HexColor, ProjectileKind } from '@/shared/types.ts'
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
  wallFace?: AssetRef
  wallHeight?: number
  objects?: Record<string, AssetRef>
  portals?: Record<string, AssetRef>
  projectiles?: Partial<Record<ProjectileKind, LobbyProjectileArt>>
  avatars?: Record<string, LobbyAvatarArt>
  appearancePackages?: Record<string, AppearanceManifest>
  appearanceAssets?: Record<string, AssetSource>
  avatarActions?: CharacterActions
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
  LobbyAvatarArt,
  LobbyAvatarDirections,
  LobbyFloorChunk,
  LobbyNameTagStyle,
  LobbyProjectileArt,
  LobbyTheme,
  ResolvedTheme,
  TileSlot,
}
