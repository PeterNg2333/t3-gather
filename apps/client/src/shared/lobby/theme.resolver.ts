import type * as z from 'zod/mini'
import {
  AssetRefSchema,
  ColorSchema,
  validateAssetReference,
  validateManifest,
} from '@/shared/assets/manifest.dto.ts'
import type { AnimationSpec, AssetManifest, AssetRef } from '@/shared/assets/manifest.dto.ts'
import { LOBBY_FALLBACK } from '@/shared/constants.ts'
import { formatSchemaProblems } from '@/shared/helpers/index.ts'
import { NameTagSchema, TileRefSchema, TileSizeSchema } from './theme.dto.ts'
import type { LobbyTheme, ResolvedTheme, TileSlot } from './theme.dto.ts'

interface ResolutionCollector {
  fallbacks: string[]
  problems: string[]
}

class ThemeResolver {
  resolve(input: unknown, fallbackTheme: LobbyTheme): ResolvedTheme {
    const rawTheme = this.toRecord(input)
    const manifestProblems = validateManifest(rawTheme.manifest)

    if (manifestProblems.length > 0) {
      return {
        theme: fallbackTheme,
        fallbacks: [...LOBBY_FALLBACK.allItems],
        problems: manifestProblems,
      }
    }

    const resolvedManifest = structuredClone(rawTheme.manifest as AssetManifest)
    const collector: ResolutionCollector = { fallbacks: [], problems: [] }

    const tileSizeProblems = formatSchemaProblems(TileSizeSchema, rawTheme.tileSize, 'tileSize')
    const tileSize = this.pickOrFallback(
      'tileSize',
      rawTheme.tileSize,
      tileSizeProblems,
      fallbackTheme.tileSize,
      collector,
    )

    const floor = this.resolveTileSlot(
      resolvedManifest,
      'floor',
      rawTheme.floor,
      fallbackTheme.floor,
      collector,
    )
    const wall = this.resolveTileSlot(
      resolvedManifest,
      'wall',
      rawTheme.wall,
      fallbackTheme.wall,
      collector,
    )
    const portal = this.resolveTileSlot(
      resolvedManifest,
      'portal',
      rawTheme.portal,
      fallbackTheme.portal,
      collector,
    )

    const background = this.resolveOptionalField(
      'background',
      rawTheme.background,
      ColorSchema,
      fallbackTheme.background,
      collector,
    )
    const nameTag = this.resolveOptionalField(
      'nameTag',
      rawTheme.nameTag,
      NameTagSchema,
      fallbackTheme.nameTag,
      collector,
    )

    const usedAnyTileFallback = LOBBY_FALLBACK.tileSlots.some((slot) =>
      collector.fallbacks.includes(slot),
    )
    if (usedAnyTileFallback) {
      this.mergeFallbackManifest(resolvedManifest, fallbackTheme.manifest)
    }

    return {
      theme: {
        manifest: resolvedManifest,
        tileSize,
        floor,
        wall,
        portal,
        background,
        nameTag,
      },
      fallbacks: collector.fallbacks,
      problems: collector.problems,
    }
  }

  private toRecord(input: unknown): Record<string, unknown> {
    if (typeof input === 'object' && input !== null) {
      return input as Record<string, unknown>
    }
    return {}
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
  ): TValue | undefined {
    if (candidateValue === undefined) {
      return undefined
    }

    const fieldProblems = formatSchemaProblems(schema, candidateValue, fieldName)
    return this.pickOrFallback(fieldName, candidateValue, fieldProblems, fallbackValue, collector)
  }

  private resolveTileSlot<TValue extends AssetRef | AssetRef[]>(
    manifest: AssetManifest,
    slot: TileSlot,
    candidateValue: unknown,
    fallbackValue: TValue,
    collector: ResolutionCollector,
  ): TValue {
    const tileProblems = this.validateTileSlot(manifest, slot, candidateValue)
    if (tileProblems.length === 0) {
      return candidateValue as TValue
    }

    collector.fallbacks.push(slot)
    collector.problems.push(...tileProblems)
    return this.prefixAssetReferences(fallbackValue)
  }

  private validateTileSlot(manifest: AssetManifest, slot: TileSlot, value: unknown): string[] {
    const schema = slot === 'portal' ? AssetRefSchema : TileRefSchema
    const shapeProblems = formatSchemaProblems(schema, value, slot)
    if (shapeProblems.length > 0) {
      return shapeProblems
    }

    const references: AssetRef[] = Array.isArray(value)
      ? (value as AssetRef[])
      : [value as AssetRef]
    const problems: string[] = []

    for (let index = 0; index < references.length; index += 1) {
      const referencePath = references.length > 1 ? `${slot}.${index}` : slot
      const referenceProblem = validateAssetReference(manifest, references[index])
      if (referenceProblem !== null) {
        problems.push(`${referencePath}: ${referenceProblem}`)
      }
    }

    return problems
  }

  private prefixAssetReferences<TValue extends AssetRef | AssetRef[]>(value: TValue): TValue {
    if (Array.isArray(value)) {
      return value.map((reference) => this.prefixSingleReference(reference)) as TValue
    }
    return this.prefixSingleReference(value) as TValue
  }

  private prefixSingleReference(reference: AssetRef): AssetRef {
    if ('animation' in reference) {
      return { animation: `${LOBBY_FALLBACK.keyPrefix}${reference.animation}` }
    }
    return { ...reference, asset: `${LOBBY_FALLBACK.keyPrefix}${reference.asset}` }
  }

  private prefixAnimationFrames(frames: AnimationSpec['frames']): AnimationSpec['frames'] {
    if (Array.isArray(frames)) {
      return frames.map((frame) => ({
        ...frame,
        asset: `${LOBBY_FALLBACK.keyPrefix}${frame.asset}`,
      }))
    }

    return {
      ...frames,
      asset: `${LOBBY_FALLBACK.keyPrefix}${frames.asset}`,
    }
  }

  private mergeFallbackManifest(
    targetManifest: AssetManifest,
    fallbackManifest: AssetManifest,
  ): void {
    for (const [assetKey, assetSource] of Object.entries(fallbackManifest.assets)) {
      targetManifest.assets[`${LOBBY_FALLBACK.keyPrefix}${assetKey}`] = assetSource
    }

    const fallbackAnimations = fallbackManifest.animations ?? {}
    for (const [animationKey, animationSpec] of Object.entries(fallbackAnimations)) {
      targetManifest.animations = {
        ...targetManifest.animations,
        [`${LOBBY_FALLBACK.keyPrefix}${animationKey}`]: {
          ...animationSpec,
          frames: this.prefixAnimationFrames(animationSpec.frames),
        },
      }
    }
  }
}

export { ThemeResolver }
