import * as z from 'zod/mini'

const BUDGET_SCENARIOS = [
  'cold-load',
  'lobby-idle',
  'warm-reload',
  'farm-enter',
  'farm-fanout',
  'arena-match',
] as const

const FirestoreUsageSchema = z.object({
  reads: z.int().check(z.gte(0)),
  writes: z.int().check(z.gte(0)),
  deletes: z.int().check(z.gte(0)),
  listeners: z.int().check(z.gte(0)),
  docBytes: z.int().check(z.gte(0)),
})

const ByteMapSchema = z.record(z.string(), z.int().check(z.gte(0)))

const UsageSchema = z.object({
  scenario: z.enum(BUDGET_SCENARIOS),
  crowd: z.int().check(z.gte(1)),
  actions: z.optional(z.int().check(z.gte(1))),
  durationMs: z.int().check(z.gte(0)),
  firestore: FirestoreUsageSchema,
  rtdb: z.object({
    connections: z.int().check(z.gte(0)),
    receivedByPath: ByteMapSchema,
    sentByPath: ByteMapSchema,
  }),
  hosting: z.object({
    assetBytes: z.int().check(z.gte(0)),
    assetRequests: z.int().check(z.gte(0)),
  }),
})

type BudgetScenario = (typeof BUDGET_SCENARIOS)[number]
type FirestoreUsage = z.infer<typeof FirestoreUsageSchema>
type Usage = z.infer<typeof UsageSchema>

export { BUDGET_SCENARIOS, FirestoreUsageSchema, UsageSchema }
export type { BudgetScenario, FirestoreUsage, Usage }
