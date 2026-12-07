import * as z from 'zod/mini'
import { AssetRefSchema } from '@/shared/assets/manifest.dto.ts'

const CharacterActionSchema = z.object({
  visual: z.optional(AssetRefSchema),
  scaleY: z.optional(z.number().check(z.gte(0.2), z.lte(2))),
  offsetY: z.optional(z.number().check(z.gte(-32), z.lte(32))),
  sway: z.optional(z.number().check(z.gte(0), z.lte(10))),
  periodMs: z.optional(z.number().check(z.gte(50), z.lte(10000))),
})
const CharacterActionsSchema = z.record(z.string(), z.record(z.string(), CharacterActionSchema))
type CharacterAction = z.infer<typeof CharacterActionSchema>
type CharacterActions = z.infer<typeof CharacterActionsSchema>

const DEFAULT_CHARACTER_ACTIONS: Readonly<Record<string, CharacterAction>> = {
  seated: { scaleY: 0.86, offsetY: 4 },
  working: { scaleY: 0.86, offsetY: 4, sway: 0.7, periodMs: 180 },
  reading: { scaleY: 0.93, sway: 0.3, periodMs: 800 },
  watering: { sway: 2, periodMs: 350 },
  relaxing: { scaleY: 0.9, sway: 0.5, periodMs: 900 },
  waving: { sway: 1.5, periodMs: 200 },
}

export { CharacterActionsSchema, DEFAULT_CHARACTER_ACTIONS }
export type { CharacterAction, CharacterActions }
