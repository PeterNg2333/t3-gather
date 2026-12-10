import { UsageSchema } from '#e2e/budget/budget.types.ts'
import type { BudgetScenario, FirestoreUsage, Usage } from '#e2e/budget/budget.types.ts'
import { subtractWire, type WireUsage } from '#e2e/budget/support/wire.ts'

type Reading = { at: number; firestore: FirestoreUsage; wire: WireUsage }
type Span = { scenario: BudgetScenario; crowd: number; actions?: number }

const subtractFirestore = (end: FirestoreUsage, start: FirestoreUsage): FirestoreUsage => ({
  reads: end.reads - start.reads,
  writes: end.writes - start.writes,
  deletes: end.deletes - start.deletes,
  listeners: end.listeners - start.listeners,
  docBytes: end.docBytes - start.docBytes,
})

const usageBetween = (span: Span, start: Reading, end: Reading): Usage => {
  const wire = subtractWire(end.wire, start.wire)
  return UsageSchema.parse({
    ...span,
    durationMs: end.at - start.at,
    firestore: subtractFirestore(end.firestore, start.firestore),
    rtdb: {
      connections: wire.connections,
      receivedByPath: wire.receivedByPath,
      sentByPath: wire.sentByPath,
    },
    hosting: { assetBytes: wire.assetBytes, assetRequests: wire.assetRequests },
  })
}

const addMaps = (
  first: Readonly<Record<string, number>>,
  second: Readonly<Record<string, number>>,
): Record<string, number> => {
  const total = { ...first }
  for (const [key, bytes] of Object.entries(second)) total[key] = (total[key] ?? 0) + bytes
  return total
}

const combineUsage = (first: Usage, second: Usage): Usage =>
  UsageSchema.parse({
    ...first,
    durationMs: Math.max(first.durationMs, second.durationMs),
    firestore: Object.fromEntries(
      Object.entries(first.firestore).map(([field, value]) => [
        field,
        value + second.firestore[field as keyof FirestoreUsage],
      ]),
    ),
    rtdb: {
      connections: first.rtdb.connections + second.rtdb.connections,
      receivedByPath: addMaps(first.rtdb.receivedByPath, second.rtdb.receivedByPath),
      sentByPath: addMaps(first.rtdb.sentByPath, second.rtdb.sentByPath),
    },
    hosting: {
      assetBytes: first.hosting.assetBytes + second.hosting.assetBytes,
      assetRequests: first.hosting.assetRequests + second.hosting.assetRequests,
    },
  })

export { combineUsage, usageBetween }
export type { Reading, Span }
