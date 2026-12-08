import { afterAll, describe, expect, test } from 'vitest'
import { AuthAdapter } from '@/kernel/firebase/auth.adapter.ts'
import type { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import { SessionService } from '@/kernel/firebase/session.service.ts'
import type { TabActivity } from '@/kernel/firebase/types.ts'
import { SERVER_TIME } from '@/kernel/ports/data.port.ts'
import { createTestClient, signInTestUser, waitFor, type TestUserName } from './emulator.helper.ts'

interface Account {
  client: FirebaseClient
  auth: AuthAdapter
  session: SessionService
}

const activeTab: TabActivity = { isActive: () => true, onChange: () => () => {} }
const accounts: Account[] = []

const openAccount = (name: TestUserName): Account => {
  const client = createTestClient(`session-${name}`)
  const auth = new AuthAdapter(client)
  const account = { client, auth, session: new SessionService({ client, auth, tab: activeTab }) }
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

  test('signing out closes the session before Firebase signs out', async () => {
    const uid = alice.auth.get().user?.uid ?? ''
    await alice.auth.signOut()
    expect(alice.session.get()).toBeNull()
    await waitFor(() => bob.session.get()?.presence.roster.get()[uid]?.online === false)
  })

  test('signing in again reuses the existing member profile', async () => {
    await signInTestUser(alice.client, 'alice')
    await waitFor(() => alice.session.get() !== null)
    expect(alice.auth.get().access).toBe('granted')
  })
})
