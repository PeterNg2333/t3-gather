import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Page } from '@playwright/test'
import { BUDGET_PROBE, BUDGET_RUN } from '#e2e/budget/budget.constants.ts'
import { FirestoreUsageSchema, UsageSchema } from '#e2e/budget/budget.types.ts'
import type { BudgetScenario, FirestoreUsage, Usage } from '#e2e/budget/budget.types.ts'
import { subtractWire, type WireUsage } from '#e2e/budget/support/wire.ts'

type Reading = { at: number; firestore: FirestoreUsage; wire: WireUsage }

const readFirestore = async (page: Page): Promise<FirestoreUsage> =>
  FirestoreUsageSchema.parse(
    await page.evaluate((key) => Reflect.get(globalThis, key), BUDGET_PROBE.firestoreGlobal),
  )

const usageBetween = (
  scenario: BudgetScenario,
  crowd: number,
  start: Reading,
  end: Reading,
): Usage => {
  const wire = subtractWire(end.wire, start.wire)
  return UsageSchema.parse({
    scenario,
    crowd,
    durationMs: end.at - start.at,
    firestore: {
      reads: end.firestore.reads - start.firestore.reads,
      writes: end.firestore.writes - start.firestore.writes,
      deletes: end.firestore.deletes - start.firestore.deletes,
      listeners: end.firestore.listeners - start.firestore.listeners,
    },
    rtdb: {
      connections: wire.connections,
      receivedByPath: wire.receivedByPath,
      sentByPath: wire.sentByPath,
    },
    hosting: { assetBytes: wire.assetBytes, assetRequests: wire.assetRequests },
  })
}

const saveUsage = async (usage: Usage): Promise<void> => {
  const directory = resolve(process.env.BUDGET_OUTPUT_DIR ?? resolve('../..', BUDGET_RUN.outputDir))
  await mkdir(directory, { recursive: true })
  await writeFile(
    resolve(directory, `${usage.scenario}-n${usage.crowd}.json`),
    `${JSON.stringify(usage, null, 2)}\n`,
  )
}

export { readFirestore, saveUsage, usageBetween }
export type { Reading }
