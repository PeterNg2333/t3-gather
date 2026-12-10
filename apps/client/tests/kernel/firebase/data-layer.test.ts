import type { FirebaseApp } from 'firebase/app'
import type { Firestore } from 'firebase/firestore'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { DEMO_PROJECT } from '@/kernel/firebase/constants.ts'
import type { UsableFirebaseConfig } from '@/kernel/firebase/types.ts'

const calls: string[] = []
const sharedDatabase = vi.hoisted(() => ({}))

vi.mock('firebase/database', () => ({
  connectDatabaseEmulator: vi.fn(() => calls.push('connectDatabaseEmulator')),
  forceWebSockets: vi.fn(() => calls.push('forceWebSockets')),
  getDatabase: vi.fn(() => {
    calls.push('getDatabase')
    return sharedDatabase
  }),
}))

const firestore = vi.hoisted(() => ({
  settings: [] as unknown[],
  failPersistent: false,
}))

vi.mock('firebase/firestore', () => ({
  connectFirestoreEmulator: vi.fn(),
  initializeFirestore: vi.fn((_app: unknown, settings: { localCache: { kind: string } }) => {
    if (firestore.failPersistent && settings.localCache.kind === 'persistent')
      throw new Error('IndexedDB is not available')
    firestore.settings.push(settings)
    return {}
  }),
  persistentLocalCache: vi.fn((settings: unknown) => ({ kind: 'persistent', settings })),
  persistentMultipleTabManager: vi.fn(() => ({ kind: 'multi-tab' })),
  memoryLocalCache: vi.fn(() => ({ kind: 'memory' })),
  terminate: vi.fn(async () => calls.push('terminate')),
  clearIndexedDbPersistence: vi.fn(async () => calls.push('clearIndexedDbPersistence')),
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
    firestore.settings.length = 0
    firestore.failPersistent = false
    vi.resetModules()
  })

  test('Firestore keeps a persistent multi-tab cache and still ignores undefined fields', async () => {
    const { openDataHandles } = await import('@/kernel/firebase/data.layer.ts')
    openDataHandles(app, config)
    expect(firestore.settings).toEqual([
      {
        ignoreUndefinedProperties: true,
        localCache: { kind: 'persistent', settings: { tabManager: { kind: 'multi-tab' } } },
      },
    ])
  })

  test('Firestore falls back to a memory cache when device storage is unavailable', async () => {
    firestore.failPersistent = true
    const { openDataHandles } = await import('@/kernel/firebase/data.layer.ts')
    expect(() => openDataHandles(app, config)).not.toThrow()
    expect(firestore.settings).toEqual([
      { ignoreUndefinedProperties: true, localCache: { kind: 'memory' } },
    ])
  })

  test('purging terminates Firestore before it clears the device cache', async () => {
    const { purgeFirestore } = await import('@/kernel/firebase/data.layer.ts')
    await purgeFirestore({} as Firestore)
    await Promise.resolve()
    expect(calls).toEqual(['terminate', 'clearIndexedDbPersistence'])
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
    expect(calls.filter((call) => call === 'connectDatabaseEmulator')).toHaveLength(1)
  })
})
