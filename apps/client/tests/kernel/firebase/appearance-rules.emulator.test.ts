import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import type { FIREBASE_EMULATOR } from '@/kernel/firebase/constants.ts'

vi.mock('@/kernel/firebase/constants.ts', async (importOriginal) => {
  const original = await importOriginal<{ FIREBASE_EMULATOR: typeof FIREBASE_EMULATOR }>()
  const environment = (globalThis as { process?: { env?: Record<string, string | undefined> } })
    .process?.env
  return {
    ...original,
    FIREBASE_EMULATOR: {
      ...original.FIREBASE_EMULATOR,
      ports: {
        ...original.FIREBASE_EMULATOR.ports,
        auth: Number(environment?.APPEARANCE_AUTH_PORT ?? original.FIREBASE_EMULATOR.ports.auth),
        firestore: Number(
          environment?.APPEARANCE_FIRESTORE_PORT ?? original.FIREBASE_EMULATOR.ports.firestore,
        ),
      },
    },
  }
})
import { FirestoreAdapter } from '@/kernel/firebase/firestore.adapter.ts'
import { DELETE_FIELD, SERVER_TIME, type DataPort, type User } from '@/kernel/sdk.ts'
import { createTestClient, signInTestUser } from './emulator.helper.ts'

type TestClient = ReturnType<typeof createTestClient>
const clients: TestClient[] = []
let alice: DataPort
let bob: DataPort
let aliceUid: string

beforeAll(async () => {
  for (const name of ['alice', 'bob'] as const) {
    const client = createTestClient(`appearance-rules-${name}`)
    clients.push(client)
    const uid = await signInTestUser(client, name)
    const { firestore } = await client.connectData()
    const player: User = { uid, displayName: name, avatar: { presetId: 'default' } }
    const data = new FirestoreAdapter(firestore, { player: () => player, now: () => Date.now() })
    if (name === 'alice') {
      alice = data
      aliceUid = uid
    } else bob = data
  }
})

afterAll(() => Promise.all(clients.map((client) => client.dispose())))

describe('official appearance reference rules', () => {
  test('keeps an official reference when a legacy client replaces avatar', async () => {
    const ref = { collection: 'members', id: aliceUid } as const
    await alice.set(ref, {
      displayName: 'Alice',
      avatar: { presetId: 'avatar-1' },
      createdAt: SERVER_TIME,
      updatedAt: SERVER_TIME,
    })
    await alice.update(ref, {
      appearanceRef: {
        source: 'official',
        packageId: 'studio-avatar-one',
        versionId: 'v1',
      },
      updatedAt: SERVER_TIME,
    })
    await alice.update(ref, {
      displayName: 'Alice new',
      avatar: { presetId: 'avatar-2' },
      updatedAt: SERVER_TIME,
    })
    const saved = await alice.transact((transaction) => transaction.get(ref))
    expect(saved?.avatar.presetId).toBe('avatar-2')
    expect(saved?.appearanceRef).toEqual({
      source: 'official',
      packageId: 'studio-avatar-one',
      versionId: 'v1',
    })
    const seenByBob = await bob.transact((transaction) => transaction.get(ref))
    expect(seenByBob?.appearanceRef).toEqual(saved?.appearanceRef)
    await expect(
      bob.update(ref, { appearanceRef: { source: 'default' }, updatedAt: SERVER_TIME }),
    ).rejects.toThrow()
    await alice.update(ref, { appearanceRef: DELETE_FIELD, updatedAt: SERVER_TIME })
    const legacy = await alice.transact((transaction) => transaction.get(ref))
    expect(legacy?.appearanceRef).toBeUndefined()
  })

  test('rejects unregistered versions and personal packages before C5', async () => {
    const ref = { collection: 'members', id: aliceUid } as const
    await expect(
      alice.update(ref, {
        appearanceRef: { source: 'official', packageId: 'studio-avatar-one', versionId: 'v2' },
        updatedAt: SERVER_TIME,
      }),
    ).rejects.toThrow()
    await expect(
      alice.update(ref, {
        appearanceRef: {
          source: 'personal',
          ownerUid: aliceUid,
          packageId: 'my-outfit',
          versionId: 'v1',
        },
        updatedAt: SERVER_TIME,
      }),
    ).rejects.toThrow()
  })
})
