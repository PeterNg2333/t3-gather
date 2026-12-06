import * as z from 'zod/mini'
import { AssetRefSchema, ColorSchema } from '@/shared/assets/manifest.dto.ts'
import type { AssetManifest, AssetRef } from '@/shared/assets/manifest.dto.ts'
import type { LOBBY_FALLBACK } from '@/shared/constants.ts'
import type { HexColor } from '@/shared/types.ts'

const TileRefSchema = z.union([AssetRefSchema, z.array(AssetRefSchema).check(z.minLength(1))])
const TileSizeSchema = z.int().check(z.positive())
const NameTagSchema = z.strictObject({
  color: ColorSchema,
  background: ColorSchema,
})

type TileSlot = (typeof LOBBY_FALLBACK.tileSlots)[number]

interface LobbyNameTagStyle {
  color: HexColor
  background: HexColor
}

interface LobbyTheme {
  manifest: AssetManifest
  tileSize: number
  floor: AssetRef | AssetRef[]
  wall: AssetRef | AssetRef[]
  portal: AssetRef
  background?: HexColor
  nameTag?: LobbyNameTagStyle
}

interface ResolvedTheme {
  theme: LobbyTheme
  fallbacks: string[]
  problems: string[]
}

export { NameTagSchema, TileRefSchema, TileSizeSchema }
export type { LobbyNameTagStyle, LobbyTheme, ResolvedTheme, TileSlot }
