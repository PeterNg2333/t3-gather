import * as z from 'zod/mini'
import { DATA_VALUES, PROJECTILE_KINDS } from '@/shared/constants.ts'
import type { Facing, GridPosition, PortalSpec, ProjectileKind } from '@/shared/types.ts'

interface LobbyTileRect {
  x: number
  y: number
  w: number
  h: number
}

type LobbyInteraction =
  | { kind: 'seat'; label: string; facing?: Facing }
  | { kind: 'reaction'; label: string; text: string; reaction?: ProjectileKind }
  | { kind: 'game'; label: string; gameId: string }

interface LobbyObject extends LobbyTileRect {
  id?: string
  asset: string
  solid?: boolean
  layer?: 'floor' | 'world'
  interaction?: LobbyInteraction
}

interface LobbyZone extends LobbyTileRect {
  label: string
}

interface LobbyLayout {
  rows: readonly string[]
  portals: Readonly<Record<string, PortalSpec>>
  floors?: Readonly<Record<string, string>>
  objects?: readonly LobbyObject[]
  zones?: readonly LobbyZone[]
  spawnPoints?: readonly GridPosition[]
}

const rect = {
  x: z.int(),
  y: z.int(),
  w: z.int().check(z.positive()),
  h: z.int().check(z.positive()),
}
const InteractionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('seat'),
    label: z.string(),
    facing: z.optional(z.enum(DATA_VALUES.facings)),
  }),
  z.object({
    kind: z.literal('reaction'),
    label: z.string(),
    text: z.string(),
    reaction: z.optional(z.enum(PROJECTILE_KINDS)),
  }),
  z.object({ kind: z.literal('game'), label: z.string(), gameId: z.string() }),
])
const LobbyLayoutSchema: z.ZodMiniType<LobbyLayout> = z.object({
  rows: z.array(z.string()).check(z.minLength(1)),
  portals: z.record(z.string(), z.object({ id: z.string(), label: z.string() })),
  floors: z.optional(z.record(z.string(), z.string())),
  objects: z.optional(
    z.array(
      z.object({
        ...rect,
        id: z.optional(z.string()),
        asset: z.string(),
        solid: z.optional(z.boolean()),
        layer: z.optional(z.enum(['floor', 'world'])),
        interaction: z.optional(InteractionSchema),
      }),
    ),
  ),
  zones: z.optional(z.array(z.object({ ...rect, label: z.string() }))),
  spawnPoints: z.optional(z.array(z.object({ x: z.int(), y: z.int() }))),
})

export { LobbyLayoutSchema }
export type { LobbyInteraction, LobbyLayout, LobbyObject, LobbyTileRect, LobbyZone }
