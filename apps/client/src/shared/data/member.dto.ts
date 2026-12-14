import * as z from 'zod/mini'
import { ColorSchema } from '@/shared/assets/manifest.dto.ts'
import { AVATAR_PATTERNS, DATA_VALUES } from '@/shared/constants.ts'
import { EpochMsSchema } from '@/shared/data/common.dto.ts'
import type { AvatarSpec } from '@/shared/types.ts'
import { AppearanceRefSchema } from '@/shared/assets/appearance-package.dto.ts'

const AvatarSpecSchema: z.ZodMiniType<AvatarSpec> = z.object({
  presetId: z.string().check(z.minLength(1)),
  customImageUrl: z.optional(z.string()),
  assetId: z.optional(z.string().check(z.regex(/^[A-Za-z0-9-]{1,64}$/))),
  actionAssetId: z.optional(z.string().check(z.regex(/^[A-Za-z0-9-]{1,64}$/))),
  mountAssetId: z.optional(z.string().check(z.regex(/^[A-Za-z0-9-]{1,64}$/))),
  tint: z.optional(ColorSchema),
  pattern: z.optional(z.enum(AVATAR_PATTERNS)),
})

const MemberDocSchema = z.object({
  displayName: z.string().check(z.minLength(1), z.maxLength(DATA_VALUES.displayNameMaxLength)),
  statusText: z.optional(z.string().check(z.maxLength(DATA_VALUES.statusTextMaxLength))),
  avatar: AvatarSpecSchema,
  appearanceRef: z.optional(AppearanceRefSchema),
  appearanceHeightTiles: z.optional(z.number()),
  createdAt: EpochMsSchema,
  updatedAt: EpochMsSchema,
})

type MemberDoc = z.infer<typeof MemberDocSchema>

export { AvatarSpecSchema, MemberDocSchema }
export type { MemberDoc }
