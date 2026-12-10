import type { APIRequestContext } from '@playwright/test'
import { BUDGET_EMULATOR } from '#e2e/budget/budget.constants.ts'
import { farmStorage, record, type JsonObject } from '#e2e/support/farm-fixture.ts'

const storageFor = (request: APIRequestContext) =>
  farmStorage(
    request,
    process.env.FIRESTORE_EMULATOR_HOST ?? BUDGET_EMULATOR.firestoreHost,
    BUDGET_EMULATOR.projectId,
  )

const seedFarmCrowd = async (
  request: APIRequestContext,
  templateName: string,
  uids: readonly string[],
): Promise<void> => {
  const storage = storageFor(request)
  const players = await storage.players()
  const template = Object.values(players)
    .map(record)
    .find((player) => player.displayName === templateName)
  if (!template) throw new Error(`Farm template player missing: ${templateName}`)
  const seats = Object.values(players).map((player) => Number(record(player).seat))
  const firstSeat = Math.max(-1, ...seats) + 1
  const crowd = Object.fromEntries(
    uids.map((uid, index): [string, JsonObject] => [
      uid,
      {
        ...structuredClone(template),
        uid,
        seat: firstSeat + index,
        displayName: `Budget farmer ${index + 1}`,
        log: [],
      },
    ]),
  )
  for (const [uid, farm] of Object.entries(crowd)) await storage.write(uid, farm)
}

const touchFarmer = async (
  request: APIRequestContext,
  uid: string,
  coins: number,
): Promise<void> => {
  const storage = storageFor(request)
  const farm = record((await storage.players())[uid])
  await storage.write(uid, { ...farm, coins })
}

const clearFarmCrowd = async (
  request: APIRequestContext,
  uids: readonly string[],
): Promise<void> => {
  const storage = storageFor(request)
  for (const uid of uids) await storage.remove(uid)
}

export { clearFarmCrowd, seedFarmCrowd, touchFarmer }
