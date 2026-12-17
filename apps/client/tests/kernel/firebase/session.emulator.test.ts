import { doc, getDoc } from 'firebase/firestore'
import { afterAll, describe, expect, test, vi } from 'vitest'
import { AuthAdapter } from '@/kernel/firebase/auth.adapter.ts'
import type { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import { SessionService } from '@/kernel/firebase/session.service.ts'
import { DeviceContentStore } from '@/kernel/host/content-store.service.ts'
import type { TabActivity } from '@/kernel/firebase/types.ts'
import { SERVER_TIME } from '@/kernel/ports/data.port.ts'
import { staticAppearancePackage } from '@/shared/assets/static-appearance.helper.ts'
import { createTestClient, signInTestUser, waitFor, type TestUserName } from './emulator.helper.ts'

interface Account {
  client: FirebaseClient
  auth: AuthAdapter
  session: SessionService
}

const image = new Blob(
  [
    Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWL6n8bwHwAAAP//t07F4gAAAAZJREFUAwAGPAJnX5i+PwAAAABJRU5ErkJggg==',
      ),
      (character) => character.charCodeAt(0),
    ),
  ],
  { type: 'image/png' },
)

const activeTab: TabActivity = { isActive: () => true, onChange: () => () => {} }
const accounts: Account[] = []

const openAccount = (name: TestUserName): Account => {
  const client = createTestClient(`session-${name}`)
  const auth = new AuthAdapter(client)
  const content = new DeviceContentStore({ channel: null })
  const account = {
    client,
    auth,
    session: new SessionService({ client, auth, tab: activeTab, content }),
  }
  accounts.push(account)
  return account
}

afterAll(async () => {
  for (const { client, auth, session } of accounts) {
    await session.dispose()
    auth.dispose()
    await client.dispose()
  }
})

describe('SessionService', () => {
  const alice = openAccount('alice')
  const bob = openAccount('bob')
  const mallory = openAccount('mallory')

  test('an allowlisted sign-in creates the member, grants access, and goes online', async () => {
    const uid = await signInTestUser(alice.client, 'alice')
    await waitFor(() => alice.session.get() !== null)
    expect(alice.auth.get().access).toBe('granted')
    expect(alice.session.get()?.needsSetup).toBe(true)
    expect(alice.session.get()?.me).toMatchObject({ uid, avatar: { presetId: 'default' } })

    await signInTestUser(bob.client, 'bob')
    await waitFor(() => bob.session.get()?.presence.roster.get()[uid]?.online === true)
  })

  test('a non-allowlisted sign-in is denied and gets no services', async () => {
    await signInTestUser(mallory.client, 'mallory')
    await waitFor(() => mallory.auth.get().access === 'denied')
    expect(mallory.session.get()).toBeNull()
  })

  test('profile edits update the live session without replacing its data or presence', async () => {
    const before = alice.session.get()!
    await before.data.merge(
      { collection: 'members', id: before.me.uid },
      {
        displayName: 'Alice Updated',
        statusText: 'In the garden',
        avatar: { presetId: 'avatar-2' },
        updatedAt: SERVER_TIME,
      },
    )
    await waitFor(() => alice.session.get()?.me.displayName === 'Alice Updated', 2000)
    expect(alice.session.get()?.needsSetup).toBe(false)
    expect(alice.session.get()?.me.avatar.presetId).toBe('avatar-2')
    expect(alice.session.get()?.me.statusText).toBe('In the garden')
    expect(alice.session.get()?.data).toBe(before.data)
    expect(alice.session.get()?.presence).toBe(before.presence)
  })

  test('a status-only edit and clearing it refresh the live session', async () => {
    const before = alice.session.get()!
    const ref = { collection: 'members', id: before.me.uid } as const
    await before.data.merge(ref, { statusText: 'Taking a break', updatedAt: SERVER_TIME })
    await waitFor(() => alice.session.get()?.me.statusText === 'Taking a break', 2000)
    await before.data.merge(ref, { statusText: '', updatedAt: SERVER_TIME })
    await waitFor(() => alice.session.get()?.me.statusText === '', 2000)
    expect(alice.session.get()?.data).toBe(before.data)
    expect(alice.session.get()?.presence).toBe(before.presence)
  })

  test('a Creator size fills an empty Profile size and never replaces a saved one', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
    const { me, data, personalAppearance } = alice.session.get()!
    const ref = { collection: 'members', id: me.uid } as const
    const height = () => alice.session.get()?.me.appearanceHeightTiles
    const apply = async (packageId: string, displayHeightTiles: number) => {
      const identity = { packageId, name: packageId }
      const { manifest, payloads } = await staticAppearancePackage(me.uid, image, identity)
      await personalAppearance!.publish({ ...manifest, displayHeightTiles }, payloads)
      await waitFor(() => {
        const applied = alice.session.get()?.me.appearanceRef
        return applied?.source === 'personal' && applied.packageId === packageId
      })
    }
    try {
      expect(height()).toBeUndefined()
      await apply('single-image', 2)
      expect(height()).toBeUndefined()
      await apply('appearance-large', 2)
      await waitFor(() => height() === 2)
      await data.merge(ref, { appearanceHeightTiles: 0.8, updatedAt: SERVER_TIME })
      await waitFor(() => height() === 0.8)
      await apply('appearance-small', 0.5)
      expect(height()).toBe(0.8)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  test('signing out closes the session and drops the Firestore cache before Firebase signs out', async () => {
    const uid = alice.auth.get().user?.uid ?? ''
    const before = (await alice.client.connectData()).firestore
    await alice.auth.signOut()
    expect(alice.session.get()).toBeNull()
    const after = (await alice.client.connectData()).firestore
    expect(after).not.toBe(before)
    expect(() => getDoc(doc(before, 'members', uid))).toThrow('terminated')
    await waitFor(() => bob.session.get()?.presence.roster.get()[uid]?.online === false)
  })

  test('signing in again reuses the existing member profile', async () => {
    await signInTestUser(alice.client, 'alice')
    await waitFor(() => alice.session.get() !== null)
    expect(alice.auth.get().access).toBe('granted')
    expect(alice.session.get()?.needsSetup).toBe(false)
  })
})
