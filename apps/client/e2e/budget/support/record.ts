import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { Page } from '@playwright/test'
import { BUDGET_PROBE, BUDGET_RUN } from '#e2e/budget/budget.constants.ts'
import { FirestoreUsageSchema } from '#e2e/budget/budget.types.ts'
import type { FirestoreUsage, Usage } from '#e2e/budget/budget.types.ts'
import { combineUsage, usageBetween, type Reading } from '#e2e/budget/support/usage.ts'
import { meterWire } from '#e2e/budget/support/wire.ts'

type Reader = () => Promise<Reading>

const EMPTY_FIRESTORE: FirestoreUsage = {
  reads: 0,
  writes: 0,
  deletes: 0,
  listeners: 0,
  docBytes: 0,
}

const readFirestore = async (page: Page): Promise<FirestoreUsage> =>
  FirestoreUsageSchema.parse(
    await page.evaluate((key) => Reflect.get(globalThis, key), BUDGET_PROBE.firestoreGlobal),
  )

const meterPage = (page: Page, origin: string): Reader => {
  const wire = meterWire(page, origin)
  return async () => ({
    at: Date.now(),
    firestore: await readFirestore(page),
    wire: await wire.read(),
  })
}

const settle = async (read: Reader, startedAt: number): Promise<Reading> => {
  let latest = await read()
  for (
    let quiet = 0;
    quiet < BUDGET_RUN.settleQuietMs && Date.now() - startedAt < BUDGET_RUN.settleMaxMs;
  ) {
    await delay(500)
    const next = await read()
    quiet = next.firestore.reads === latest.firestore.reads ? quiet + 500 : 0
    latest = next
  }
  return latest
}

const saveUsage = async (usage: Usage): Promise<void> => {
  const directory = resolve(process.env.BUDGET_OUTPUT_DIR ?? resolve('../..', BUDGET_RUN.outputDir))
  await mkdir(directory, { recursive: true })
  await writeFile(
    resolve(directory, `${usage.scenario}-n${usage.crowd}.json`),
    `${JSON.stringify(usage, null, 2)}\n`,
  )
}

export { EMPTY_FIRESTORE, combineUsage, meterPage, readFirestore, saveUsage, settle, usageBetween }
export type { Reader, Reading }
