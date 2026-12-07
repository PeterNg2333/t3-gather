import * as z from 'zod/mini'
import { isUploadedImage } from '@/shared/assets/upload.helper.ts'
import { EpochMsSchema } from './common.dto.ts'

const SCENE_TEMPLATES = ['decoration', 'plant', 'seat', 'computer'] as const
const SceneObjectDocSchema = z.object({
  skinId: z.string().check(z.regex(/^[a-z][a-z0-9-]{0,63}$/)),
  targetId: z.nullable(z.string().check(z.minLength(1), z.maxLength(100))),
  name: z.string().check(z.minLength(1), z.maxLength(80)),
  imageUrl: z.optional(z.string().check(z.refine(isUploadedImage))),
  assetId: z.optional(z.string().check(z.regex(/^[A-Za-z0-9-]{1,64}$/))),
  assetOwnerId: z.optional(z.string().check(z.minLength(1))),
  x: z.int().check(z.gte(0), z.lte(255)),
  y: z.int().check(z.gte(0), z.lte(255)),
  w: z.int().check(z.gte(1), z.lte(4)),
  h: z.int().check(z.gte(1), z.lte(4)),
  template: z.enum(SCENE_TEMPLATES),
  enabled: z.boolean(),
  updatedBy: z.string(),
  updatedAt: EpochMsSchema,
})
type SceneObjectDoc = z.infer<typeof SceneObjectDocSchema>
export { SceneObjectDocSchema, SCENE_TEMPLATES }
export type { SceneObjectDoc }
