import type { APIRequestContext } from '@playwright/test'
import { BUDGET_EMULATOR } from '#e2e/budget/budget.constants.ts'
import { decode, encode, record, type JsonObject } from '#e2e/support/farm-fixture.ts'

const farmUrl = `http://${process.env.FIRESTORE_EMULATOR_HOST ?? BUDGET_EMULATOR.firestoreHost}/v1/projects/${BUDGET_EMULATOR.projectId}/databases/(default)/documents/gameRooms/qq-farm__team-farm`

const playerPath = (uid: string, field?: string): string =>
  `state.players.\`${uid}\`${field ? `.${field}` : ''}`

const maskQuery = (paths: readonly string[]): string =>
  paths.map((path) => `updateMask.fieldPaths=${encodeURIComponent(path)}`).join('&')

const readPlayers = async (request: APIRequestContext): Promise<JsonObject> => {
  const response = await request.get(farmUrl, { headers: BUDGET_EMULATOR.adminHeaders })
  if (!response.ok()) throw new Error(`Farm read failed: ${response.status()}`)
  const document = (await response.json()) as { fields: { state: Parameters<typeof decode>[0] } }
  return record(record(decode(document.fields.state)).players)
}

const patchPlayers = async (
  request: APIRequestContext,
  paths: readonly string[],
  players: JsonObject,
): Promise<void> => {
  const response = await request.patch(`${farmUrl}?${maskQuery(paths)}`, {
    headers: BUDGET_EMULATOR.adminHeaders,
    data: { fields: { state: encode({ players }) } },
  })
  if (!response.ok()) throw new Error(`Farm write failed: ${response.status()}`)
}

const seedFarmCrowd = async (
  request: APIRequestContext,
  templateName: string,
  uids: readonly string[],
): Promise<void> => {
  const players = await readPlayers(request)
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
  await patchPlayers(
    request,
    uids.map((uid) => playerPath(uid)),
    crowd,
  )
}

const touchFarmer = (request: APIRequestContext, uid: string, coins: number): Promise<void> =>
  patchPlayers(request, [playerPath(uid, 'coins')], { [uid]: { coins } })

const clearFarmCrowd = (request: APIRequestContext, uids: readonly string[]): Promise<void> =>
  patchPlayers(
    request,
    uids.map((uid) => playerPath(uid)),
    {},
  )

export { clearFarmCrowd, seedFarmCrowd, touchFarmer }
