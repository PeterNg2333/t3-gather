import * as z from 'zod/mini'
import { EpochMsSchema } from './common.dto.ts'

const ASSET_SLOT_IDS = ['0', '1', '2', '3', '4', '5', '6', '7'] as const
const ASSET_KINDS = ['avatar', 'actions', 'mount', 'furniture', 'background'] as const
const ASSET_QUOTA = { count: 8, imageLength: 32768, totalLength: 262144 } as const
const AssetSlotSchema = z.object({
  id: z.string().check(z.regex(/^[A-Za-z0-9-]{1,64}$/)),
  name: z.string().check(z.minLength(1), z.maxLength(80)),
  kind: z.enum(ASSET_KINDS),
  imageUrl: z
    .string()
    .check(
      z.maxLength(ASSET_QUOTA.imageLength),
      z.regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/),
    ),
})
const AssetLibraryDocSchema = z.object({
  slots: z.partialRecord(z.enum(ASSET_SLOT_IDS), AssetSlotSchema),
  updatedAt: EpochMsSchema,
})
type AssetSlotId = (typeof ASSET_SLOT_IDS)[number]
type AssetKind = (typeof ASSET_KINDS)[number]
type AssetSlot = z.infer<typeof AssetSlotSchema>
type AssetLibraryDoc = z.infer<typeof AssetLibraryDocSchema>

export { ASSET_SLOT_IDS, ASSET_KINDS, ASSET_QUOTA, AssetLibraryDocSchema, AssetSlotSchema }
export type { AssetLibraryDoc, AssetSlot, AssetSlotId, AssetKind }
