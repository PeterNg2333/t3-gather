import { afterAll, describe, expect, test, vi } from 'vitest'
import { AuthAdapter } from '@/kernel/firebase/auth.adapter.ts'
import type { AuthSnapshot } from '@/kernel/ports/auth.port.ts'
import { createTestClient, signInTestUser, waitFor } from './emulator.helper.ts'

const client = createTestClient('auth')
const auth = new AuthAdapter(client)

afterAll(async () => {
  auth.dispose()
  await client.dispose()
})

describe('AuthAdapter against the Auth emulator', () => {
  test('starts unknown and settles as signed out', async () => {
    await waitFor(() => auth.get().status === 'signed-out')
    expect(auth.get()).toEqual({ status: 'signed-out', access: 'pending', user: null, error: null })
  })

  test('publishes the signed-in Google user with pending access', async () => {
    const seen: AuthSnapshot[] = []
    const stop = auth.subscribe((snapshot) => seen.push(snapshot))
    const uid = await signInTestUser(client, 'alice')
    await waitFor(() => auth.get().status === 'signed-in')
    stop()
    expect(auth.get()).toMatchObject({
      status: 'signed-in',
      access: 'pending',
      user: { uid, email: 'alice@example.com' },
    })
    expect(seen.at(-1)?.user?.uid).toBe(uid)
  })

  test('access changes only while signed in', () => {
    auth.setAccess('granted')
    expect(auth.get().access).toBe('granted')
  })

  test('runs every hook before signing out, even when one fails', async () => {
    const uidsSeenByHooks: (string | undefined)[] = []
    const removed = vi.fn()
    const stopFailing = auth.beforeSignOut(() => Promise.reject(new Error('boom')))
    const stopRecording = auth.beforeSignOut(async () => {
      uidsSeenByHooks.push(client.auth.currentUser?.uid)
    })
    auth.beforeSignOut(removed)()
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    await auth.signOut()
    await waitFor(() => auth.get().status === 'signed-out')

    expect(uidsSeenByHooks).toHaveLength(1)
    expect(uidsSeenByHooks[0]).toBeDefined()
    expect(removed).not.toHaveBeenCalled()
    expect(errorSpy).toHaveBeenCalledWith('beforeSignOut hook failed', expect.any(Error))
    auth.setAccess('granted')
    expect(auth.get().access).toBe('pending')
    stopFailing()
    stopRecording()
    errorSpy.mockRestore()
  })
})
