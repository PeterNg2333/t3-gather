import { expect } from 'vitest'
import { DEMO_PROJECT, FIREBASE_EMULATOR } from '@/kernel/firebase/constants.ts'
import type { FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'

const firestoreValue = (value: unknown): unknown => {
  if (value === null) return { nullValue: null }
  if (typeof value === 'string') return { stringValue: value }
  if (typeof value === 'boolean') return { booleanValue: value }
  if (typeof value === 'number') return { integerValue: String(value) }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(firestoreValue) } }
  return {
    mapValue: {
      fields: Object.fromEntries(
        Object.entries(value as object).map(([key, item]) => [key, firestoreValue(item)]),
      ),
    },
  }
}

const seedRoom = async (room: { ref: { id: string } }, state: FarmRoomState) => {
  const { host, ports } = FIREBASE_EMULATOR
  const response = await fetch(
    `http://${host}:${ports.firestore}/v1/projects/${DEMO_PROJECT.projectId}/databases/(default)/documents/gameRooms/${room.ref.id}`,
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          gameId: { stringValue: 'qq-farm' },
          roomId: { stringValue: room.ref.id.slice('qq-farm__'.length) },
          schemaVersion: { integerValue: '1' },
          revision: { integerValue: '1' },
          updatedAt: { timestampValue: new Date().toISOString() },
          updatedBy: { stringValue: Object.keys(state.players)[0] },
          state: firestoreValue(state),
        },
      }),
    },
  )
  expect(response.ok, await response.text()).toBe(true)
}

export { seedRoom }
