import type { APIRequestContext } from '@playwright/test'
import { BUDGET_EMULATOR } from '#e2e/budget/budget.constants.ts'

const firestoreBase = `http://${process.env.FIRESTORE_EMULATOR_HOST ?? BUDGET_EMULATOR.firestoreHost}/v1/projects/${BUDGET_EMULATOR.projectId}/databases/(default)/documents`
const databaseBase = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? BUDGET_EMULATOR.databaseHost}`

const rtdbPatch = async (request: APIRequestContext, data: object): Promise<void> => {
  const response = await request.patch(`${databaseBase}/.json?ns=${BUDGET_EMULATOR.namespace}`, {
    headers: BUDGET_EMULATOR.adminHeaders,
    data,
  })
  if (!response.ok()) throw new Error(`Crowd RTDB write failed: ${response.status()}`)
}

const joinCrowd = async (request: APIRequestContext, size: number): Promise<string[]> => {
  const uids = Array.from(
    { length: size },
    (_, index) => `budget-crowd-${String(index + 1).padStart(2, '0')}`,
  )
  const now = Date.now()
  for (const [index, uid] of uids.entries()) {
    const response = await request.patch(`${firestoreBase}/members/${uid}`, {
      headers: BUDGET_EMULATOR.adminHeaders,
      data: {
        fields: {
          displayName: { stringValue: `Budget teammate ${index + 1}` },
          avatar: { mapValue: { fields: { presetId: { stringValue: 'default' } } } },
          createdAt: { integerValue: String(now) },
          updatedAt: { integerValue: String(now) },
        },
      },
    })
    if (!response.ok()) throw new Error(`Crowd member ${uid} failed: ${response.status()}`)
  }
  await rtdbPatch(
    request,
    Object.fromEntries(
      uids.flatMap((uid, index) => [
        [
          `roster/${uid}`,
          {
            sessions: { budget: { location: { area: 'lobby' }, lastSeen: now, t3Active: false } },
            lastSeen: now,
          },
        ],
        [
          `status/${uid}`,
          {
            sessions: { budget: { location: { area: 'lobby' }, lastSeen: now, t3Active: false } },
            lastSeen: now,
          },
        ],
        [
          `pos/${uid}`,
          { x: 12 + (index % 4), y: 7 + Math.floor(index / 4), f: 'down', m: false, t: now },
        ],
      ]),
    ),
  )
  return uids
}

const leaveCrowd = (request: APIRequestContext, uids: readonly string[]): Promise<void> =>
  rtdbPatch(
    request,
    Object.fromEntries(
      uids.flatMap((uid) => [
        [`roster/${uid}`, null],
        [`status/${uid}`, null],
        [`pos/${uid}`, null],
      ]),
    ),
  )

export { joinCrowd, leaveCrowd }
