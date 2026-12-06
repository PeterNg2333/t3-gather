import type * as z from 'zod/mini'
import { AssetRefSchema, validateAssetReference } from '@/shared/assets/manifest.dto.ts'
import type { AssetManifest, AssetRef } from '@/shared/assets/manifest.dto.ts'
import { LOBBY_FALLBACK } from '@/shared/constants.ts'
import { formatSchemaProblems } from '@/shared/helpers/index.ts'
import { AvatarArtSchema, ProjectileArtSchema, TileRefSchema } from './theme.dto.ts'
import type { LobbyAvatarArt, LobbyProjectileArt } from './theme.dto.ts'

interface ArtSlot<TValue> {
  schema: z.ZodMiniType
  refs: (value: TValue) => AssetRef[]
  prefix: (value: TValue) => TValue
}

const prefixRef = (reference: AssetRef): AssetRef =>
  'animation' in reference
    ? { animation: `${LOBBY_FALLBACK.keyPrefix}${reference.animation}` }
    : { ...reference, asset: `${LOBBY_FALLBACK.keyPrefix}${reference.asset}` }

const REF_SLOT: ArtSlot<AssetRef> = {
  schema: AssetRefSchema,
  refs: (value) => [value],
  prefix: prefixRef,
}

const TILE_SLOT: ArtSlot<AssetRef | AssetRef[]> = {
  schema: TileRefSchema,
  refs: (value) => (Array.isArray(value) ? value : [value]),
  prefix: (value) => (Array.isArray(value) ? value.map(prefixRef) : prefixRef(value)),
}

const PROJECTILE_SLOT: ArtSlot<LobbyProjectileArt> = {
  schema: ProjectileArtSchema,
  refs: (value) => (value.impact ? [value.asset, value.impact] : [value.asset]),
  prefix: (value) =>
    value.impact
      ? { ...value, asset: prefixRef(value.asset), impact: prefixRef(value.impact) }
      : { ...value, asset: prefixRef(value.asset) },
}

const AVATAR_SLOT: ArtSlot<LobbyAvatarArt> = {
  schema: AvatarArtSchema,
  refs: (value) => ('down' in value ? [value.down, value.up, value.left, value.right] : [value]),
  prefix: (value) =>
    'down' in value
      ? {
          down: prefixRef(value.down),
          up: prefixRef(value.up),
          left: prefixRef(value.left),
          right: prefixRef(value.right),
        }
      : prefixRef(value),
}

const collectArtProblems = <TValue>(
  manifest: AssetManifest,
  path: string,
  slot: ArtSlot<TValue>,
  value: unknown,
): string[] => {
  const shapeProblems = formatSchemaProblems(slot.schema, value, path)
  if (shapeProblems.length > 0) {
    return shapeProblems
  }

  const references = slot.refs(value as TValue)
  return references.flatMap((reference, index) => {
    const problem = validateAssetReference(manifest, reference)
    const referencePath = references.length > 1 ? `${path}.${index}` : path
    return problem === null ? [] : [`${referencePath}: ${problem}`]
  })
}

export { AVATAR_SLOT, collectArtProblems, PROJECTILE_SLOT, REF_SLOT, TILE_SLOT }
export type { ArtSlot }
