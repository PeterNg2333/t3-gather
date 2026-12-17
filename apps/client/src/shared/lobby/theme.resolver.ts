import * as z from 'zod/mini'
import { mergeFallbackManifest } from './fallback-manifest.helper.ts'
import {
  AssetSourceSchema,
  ColorSchema,
  validateAssetReference,
  validateManifest,
} from '@/shared/assets/manifest.dto.ts'
import type { AssetManifest } from '@/shared/assets/manifest.dto.ts'
import { LOBBY_FALLBACK } from '@/shared/constants.ts'
import { formatSchemaProblems } from '@/shared/helpers/index.ts'
import { LobbyLayoutSchema } from './layout.dto.ts'
import { CharacterActionsSchema } from './actions.catalog.ts'
import { AppearanceManifestSchema } from '@/shared/assets/appearance-package.dto.ts'
import {
  AVATAR_SLOT,
  collectArtProblems,
  PROJECTILE_SLOT,
  REF_SLOT,
  TILE_SLOT,
} from './theme-art.helper.ts'
import type { ArtSlot } from './theme-art.helper.ts'
import {
  ArtKeySchema,
  EnvironmentSchema,
  FloorChunkSchema,
  NameTagSchema,
  ProjectileKindSchema,
  TileSizeSchema,
  ZoomSchema,
  WallHeightSchema,
} from './theme.dto.ts'
import type { LobbyFloorChunk, LobbyTheme, ResolvedTheme } from './theme.dto.ts'

interface ResolutionCollector {
  manifest: AssetManifest
  fallbacks: string[]
  problems: string[]
  borrowedArt: boolean
}

type ArtMap<TValue> = Readonly<Partial<Record<string, TValue>>>

class ThemeResolver {
  resolve(input: unknown, fallbackTheme: LobbyTheme): ResolvedTheme {
    const rawTheme = this.isRecord(input) ? input : {}
    const manifestProblems = validateManifest(rawTheme.manifest)

    if (manifestProblems.length > 0) {
      return {
        theme: fallbackTheme,
        fallbacks: [...LOBBY_FALLBACK.allItems],
        problems: manifestProblems,
      }
    }

    const collector: ResolutionCollector = {
      manifest: structuredClone(rawTheme.manifest as AssetManifest),
      fallbacks: [],
      problems: [],
      borrowedArt: false,
    }

    const theme: LobbyTheme = {
      ...this.resolveBasic(rawTheme, fallbackTheme, collector),
      ...this.resolveArt(rawTheme, fallbackTheme, collector),
      ...this.resolveAppearance(rawTheme, fallbackTheme, collector),
    }

    if (collector.borrowedArt) {
      mergeFallbackManifest(collector.manifest, fallbackTheme.manifest)
    }

    return { theme, fallbacks: collector.fallbacks, problems: collector.problems }
  }

  private resolveBasic(
    rawTheme: Record<string, unknown>,
    fallbackTheme: LobbyTheme,
    collector: ResolutionCollector,
  ): Pick<
    LobbyTheme,
    'layout' | 'manifest' | 'tileSize' | 'floor' | 'wall' | 'portal' | 'background' | 'nameTag'
  > {
    return {
      layout: this.resolveOptionalField(
        'layout',
        rawTheme.layout,
        LobbyLayoutSchema,
        fallbackTheme.layout,
        collector,
      ),
      manifest: collector.manifest,
      tileSize: this.pickOrFallback(
        'tileSize',
        rawTheme.tileSize,
        formatSchemaProblems(TileSizeSchema, rawTheme.tileSize, 'tileSize'),
        fallbackTheme.tileSize,
        collector,
      ),
      floor: this.resolveRequiredArt(
        'floor',
        TILE_SLOT,
        rawTheme.floor,
        fallbackTheme.floor,
        collector,
      ),
      wall: this.resolveRequiredArt(
        'wall',
        TILE_SLOT,
        rawTheme.wall,
        fallbackTheme.wall,
        collector,
      ),
      portal: this.resolveRequiredArt(
        'portal',
        REF_SLOT,
        rawTheme.portal,
        fallbackTheme.portal,
        collector,
      ),
      background: this.resolveOptionalField(
        'background',
        rawTheme.background,
        ColorSchema,
        fallbackTheme.background,
        collector,
      ),
      nameTag: this.resolveOptionalField(
        'nameTag',
        rawTheme.nameTag,
        NameTagSchema,
        fallbackTheme.nameTag,
        collector,
      ),
    }
  }

  private resolveArt(
    rawTheme: Record<string, unknown>,
    fallbackTheme: LobbyTheme,
    collector: ResolutionCollector,
  ): Pick<
    LobbyTheme,
    | 'floors'
    | 'chunks'
    | 'wallFace'
    | 'wallHeight'
    | 'objects'
    | 'portals'
    | 'projectiles'
    | 'avatars'
  > {
    return {
      floors: this.resolveArtMap(
        'floors',
        ArtKeySchema,
        TILE_SLOT,
        rawTheme.floors,
        fallbackTheme.floors,
        collector,
      ),
      chunks: this.resolveChunks(
        rawTheme.chunks,
        fallbackTheme.chunks,
        rawTheme.inheritFallbackChunks === true,
        collector,
      ),
      wallFace: this.resolveArtItem(
        'wallFace',
        REF_SLOT,
        rawTheme.wallFace,
        fallbackTheme.wallFace,
        collector,
      ),
      wallHeight: this.resolveOptionalField(
        'wallHeight',
        rawTheme.wallHeight,
        WallHeightSchema,
        fallbackTheme.wallHeight,
        collector,
      ),
      objects: this.resolveArtMap(
        'objects',
        ArtKeySchema,
        REF_SLOT,
        rawTheme.objects,
        fallbackTheme.objects,
        collector,
      ),
      portals: this.resolveArtMap(
        'portals',
        ArtKeySchema,
        REF_SLOT,
        rawTheme.portals,
        fallbackTheme.portals,
        collector,
      ),
      projectiles: this.resolveArtMap(
        'projectiles',
        ProjectileKindSchema,
        PROJECTILE_SLOT,
        rawTheme.projectiles,
        fallbackTheme.projectiles,
        collector,
      ),
      avatars: this.resolveArtMap(
        'avatars',
        ArtKeySchema,
        AVATAR_SLOT,
        rawTheme.avatars,
        fallbackTheme.avatars,
        collector,
      ),
    }
  }

  private resolveAppearance(
    rawTheme: Record<string, unknown>,
    fallbackTheme: LobbyTheme,
    collector: ResolutionCollector,
  ): Pick<
    LobbyTheme,
    'appearancePackages' | 'appearanceAssets' | 'zoom' | 'avatarActions' | 'environment'
  > {
    return {
      appearancePackages: this.resolveOptionalField(
        'appearancePackages',
        rawTheme.appearancePackages,
        z.record(z.string(), AppearanceManifestSchema),
        fallbackTheme.appearancePackages,
        collector,
        true,
      ),
      appearanceAssets: this.resolveOptionalField(
        'appearanceAssets',
        rawTheme.appearanceAssets,
        z.record(ArtKeySchema, AssetSourceSchema),
        fallbackTheme.appearanceAssets,
        collector,
        true,
      ),
      zoom: this.resolveOptionalField(
        'zoom',
        rawTheme.zoom,
        ZoomSchema,
        fallbackTheme.zoom,
        collector,
      ),
      avatarActions: this.resolveOptionalField(
        'avatarActions',
        rawTheme.avatarActions,
        CharacterActionsSchema,
        fallbackTheme.avatarActions,
        collector,
        true,
      ),
      environment: this.resolveOptionalField(
        'environment',
        rawTheme.environment,
        EnvironmentSchema,
        fallbackTheme.environment,
        collector,
      ),
    }
  }

  private resolveChunks(
    candidateValue: unknown,
    fallbackChunks: readonly LobbyFloorChunk[] | undefined,
    inheritFallback: boolean,
    collector: ResolutionCollector,
  ): readonly LobbyFloorChunk[] | undefined {
    const valid: LobbyFloorChunk[] = []
    if (inheritFallback && fallbackChunks && fallbackChunks.length > 0) {
      collector.borrowedArt = true
      for (const chunk of fallbackChunks) {
        valid.push({ ...chunk, asset: REF_SLOT.prefix(chunk.asset) })
      }
    }

    if (candidateValue === undefined) {
      return valid.length > 0 ? valid : undefined
    }
    if (!Array.isArray(candidateValue)) {
      collector.problems.push('chunks: expected an array')
      return valid.length > 0 ? valid : undefined
    }

    candidateValue.forEach((entry, index) => {
      const path = `chunks.${index}`
      const shapeProblems = formatSchemaProblems(FloorChunkSchema, entry, path)
      if (shapeProblems.length > 0) {
        collector.problems.push(...shapeProblems)
        return
      }
      const chunk = entry as LobbyFloorChunk
      const assetProblem = validateAssetReference(collector.manifest, chunk.asset)
      if (assetProblem !== null) {
        collector.problems.push(`${path}.asset: ${assetProblem}`)
        return
      }
      valid.push(chunk)
    })

    return valid.length > 0 ? valid : undefined
  }

  private isRecord(input: unknown): input is Record<string, unknown> {
    return typeof input === 'object' && input !== null && !Array.isArray(input)
  }

  private pickOrFallback<TValue>(
    fieldName: string,
    candidateValue: unknown,
    fieldProblems: readonly string[],
    fallbackValue: TValue,
    collector: ResolutionCollector,
  ): TValue {
    if (fieldProblems.length === 0) {
      return candidateValue as TValue
    }

    collector.fallbacks.push(fieldName)
    collector.problems.push(...fieldProblems)
    return fallbackValue
  }

  private resolveOptionalField<TValue>(
    fieldName: string,
    candidateValue: unknown,
    schema: z.ZodMiniType,
    fallbackValue: TValue | undefined,
    collector: ResolutionCollector,
    inheritWhenMissing = false,
  ): TValue | undefined {
    if (candidateValue === undefined) {
      return inheritWhenMissing ? fallbackValue : undefined
    }

    const fieldProblems = formatSchemaProblems(schema, candidateValue, fieldName)
    return this.pickOrFallback(fieldName, candidateValue, fieldProblems, fallbackValue, collector)
  }

  private resolveRequiredArt<TValue>(
    path: string,
    slot: ArtSlot<TValue>,
    candidateValue: unknown,
    fallbackValue: TValue,
    collector: ResolutionCollector,
  ): TValue {
    const problems = collectArtProblems(collector.manifest, path, slot, candidateValue)
    if (problems.length === 0) {
      return candidateValue as TValue
    }

    collector.fallbacks.push(path)
    collector.problems.push(...problems)
    collector.borrowedArt = true
    return slot.prefix(fallbackValue)
  }

  private resolveArtItem<TValue>(
    path: string,
    slot: ArtSlot<TValue>,
    candidateValue: unknown,
    fallbackValue: TValue | undefined,
    collector: ResolutionCollector,
  ): TValue | undefined {
    if (candidateValue !== undefined) {
      const problems = collectArtProblems(collector.manifest, path, slot, candidateValue)
      if (problems.length === 0) {
        return candidateValue as TValue
      }
      collector.problems.push(...problems)
    } else if (fallbackValue === undefined) {
      return undefined
    }

    collector.fallbacks.push(path)
    if (fallbackValue === undefined) {
      return undefined
    }

    collector.borrowedArt = true
    return slot.prefix(fallbackValue)
  }

  private resolveArtMap<TValue>(
    field: string,
    keySchema: z.ZodMiniType,
    slot: ArtSlot<TValue>,
    candidateValue: unknown,
    fallbackMap: ArtMap<TValue> | undefined,
    collector: ResolutionCollector,
  ): Record<string, TValue> | undefined {
    if (candidateValue === undefined && fallbackMap === undefined) {
      return undefined
    }

    if (candidateValue !== undefined && !this.isRecord(candidateValue)) {
      collector.problems.push(`${field}: expected object`)
    }

    const candidateMap = this.isRecord(candidateValue) ? candidateValue : {}
    const fallbackEntries: ArtMap<TValue> = fallbackMap ?? {}
    const keys = new Set([...Object.keys(candidateMap), ...Object.keys(fallbackEntries)])
    const resolved: Record<string, TValue> = {}

    for (const key of keys) {
      const path = `${field}.${key}`
      const keyProblems = formatSchemaProblems(keySchema, key, path)
      collector.problems.push(...keyProblems)
      const value =
        keyProblems.length === 0
          ? this.resolveArtItem(path, slot, candidateMap[key], fallbackEntries[key], collector)
          : undefined
      if (value !== undefined) {
        resolved[key] = value
      }
    }
    return resolved
  }
}

export { ThemeResolver }
