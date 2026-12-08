import * as z from 'zod/mini'
import { BASE_BACKGROUNDS, BASE_LIMITS, FURNITURE_KINDS } from './base.catalog.ts'

const BaseItemSchema = z.object({
  kind: z.enum(FURNITURE_KINDS),
  x: z.int().check(z.gte(0), z.lt(BASE_LIMITS.columns)),
  y: z.int().check(z.gte(0), z.lt(BASE_LIMITS.rows)),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  assetId: z.nullable(z.string().check(z.regex(/^[A-Za-z0-9-]{1,64}$/))),
})
const BaseStateSchema = z.object({
  ownerId: z.string(),
  coins: z.int().check(z.gte(0), z.lte(BASE_LIMITS.maxCoins)),
  allowanceClaimedAt: z.optional(z.int().check(z.gte(0))),
  items: z
    .record(z.string().check(z.regex(/^[0-9]{1,7}$/)), BaseItemSchema)
    .check(z.refine((items) => Object.keys(items).length <= BASE_LIMITS.maxItems)),
  background: z.enum(BASE_BACKGROUNDS),
  backgroundAssetId: z.nullable(z.string().check(z.regex(/^[A-Za-z0-9-]{1,64}$/))),
  nextId: z.int().check(z.gte(0), z.lte(BASE_LIMITS.maxPurchases)),
  lastAction: z.object({
    type: z.enum(['create', 'buy', 'move', 'sell', 'background', 'claim-allowance']),
    itemId: z.string(),
  }),
})
type BaseItem = z.infer<typeof BaseItemSchema>
type BaseState = z.infer<typeof BaseStateSchema>
type BaseAction =
  | { type: 'claim-allowance' }
  | { type: 'buy'; kind: BaseItem['kind']; assetId?: string }
  | { type: 'move'; itemId: string; x: number; y: number; rotation: BaseItem['rotation'] }
  | { type: 'sell'; itemId: string }
  | { type: 'background'; background: BaseState['background']; assetId?: string }

export { BaseStateSchema }
export type { BaseItem, BaseState, BaseAction }
