import { onValue, ref } from 'firebase/database'
import { doc, getDoc } from 'firebase/firestore'
import { afterAll, describe, expect, test } from 'vitest'
import { RTDB_PATHS } from '@/kernel/firebase/constants.ts'
import { createTestClient, waitFor } from './emulator.helper.ts'

const client = createTestClient('client')

afterAll(() => client.dispose())

describe('FirebaseClient against the emulators', () => {
  test('opens the data layer once and reuses it', async () => {
    const first = await client.connectData()
    const second = await client.connectData()
    expect(second).toBe(first)
  })

  test('connects to the database emulator', async () => {
    const { database } = await client.connectData()
    let connected = false
    const stop = onValue(ref(database, RTDB_PATHS.connected), (snapshot) => {
      connected = snapshot.val() === true
    })
    await waitFor(() => connected)
    stop()
  })

  test('reaches the Firestore emulator with the generated rules loaded', async () => {
    const { firestore } = await client.connectData()
    await expect(getDoc(doc(firestore, 'members', 'nobody'))).rejects.toMatchObject({
      code: 'permission-denied',
    })
  })
})
