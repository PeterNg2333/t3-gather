import type { FirebaseApp } from 'firebase/app'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { DEMO_PROJECT } from '@/kernel/firebase/constants.ts'
import type { UsableFirebaseConfig } from '@/kernel/firebase/types.ts'

const calls: string[] = []

vi.mock('firebase/database', () => ({
  connectDatabaseEmulator: vi.fn(() => calls.push('connectDatabaseEmulator')),
  forceWebSockets: vi.fn(() => calls.push('forceWebSockets')),
  getDatabase: vi.fn(() => {
    calls.push('getDatabase')
    return {}
  }),
}))

vi.mock('firebase/firestore', () => ({
  connectFirestoreEmulator: vi.fn(),
  initializeFirestore: vi.fn(() => ({})),
}))

const app = {} as FirebaseApp
const config: UsableFirebaseConfig = {
  kind: 'project',
  options: DEMO_PROJECT,
  companyDomain: null,
}

describe('openDataHandles', () => {
  beforeEach(() => {
    calls.length = 0
    vi.resetModules()
  })

  test('emulator mode forces WebSockets before the database opens so a stale local WebSocket failure never slows the next session', async () => {
    const { openDataHandles } = await import('@/kernel/firebase/data.layer.ts')
    openDataHandles(app, { ...config, kind: 'emulator' })
    expect(calls).toEqual(['forceWebSockets', 'getDatabase', 'connectDatabaseEmulator'])
  })

  test('a real project keeps the SDK long-polling fallback for networks that block WebSockets', async () => {
    const { openDataHandles } = await import('@/kernel/firebase/data.layer.ts')
    openDataHandles(app, config)
    openDataHandles(app, config)
    expect(calls).toEqual(['getDatabase', 'getDatabase'])
  })

  test('emulator mode forces WebSockets only once across sign-out and sign-in', async () => {
    const { openDataHandles } = await import('@/kernel/firebase/data.layer.ts')
    openDataHandles(app, { ...config, kind: 'emulator' })
    openDataHandles(app, { ...config, kind: 'emulator' })
    expect(calls.filter((call) => call === 'forceWebSockets')).toHaveLength(1)
  })
})
