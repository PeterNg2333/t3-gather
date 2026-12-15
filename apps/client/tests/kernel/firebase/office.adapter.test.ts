import type { Database, DatabaseReference, DataSnapshot } from 'firebase/database'
import type * as FirebaseDatabase from 'firebase/database'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { OfficeAdapter, parseOfficeSnapshot } from '@/kernel/firebase/office.adapter.ts'
import { OFFICE_LIMITS } from '@/shared/data/office.dto.ts'

const fake = vi.hoisted(() => ({
  listeners: new Map<string, Set<(snapshot: DataSnapshot) => void>>(),
  sets: [] as { path: string; value: unknown }[],
  removes: [] as string[],
}))

vi.mock('firebase/database', async (original) => ({
  ...(await original<typeof FirebaseDatabase>()),
  ref: vi.fn((_database: Database, path = '') => ({ toString: () => path })),
  onValue: vi.fn((target: DatabaseReference, receive: (snapshot: DataSnapshot) => void) => {
    const path = target.toString()
    const listeners = fake.listeners.get(path) ?? new Set()
    listeners.add(receive)
    fake.listeners.set(path, listeners)
    return () => {
      listeners.delete(receive)
    }
  }),
  onDisconnect: vi.fn(() => ({
    remove: async () => {},
    cancel: async () => {},
  })),
  set: vi.fn(async (target: DatabaseReference, value: unknown) => {
    fake.sets.push({ path: target.toString(), value })
  }),
  remove: vi.fn(async (target: DatabaseReference) => {
    fake.removes.push(target.toString())
  }),
  serverTimestamp: () => ({ '.sv': 'timestamp' }),
}))

const deliver = (path: string, value: unknown): void => {
  const snapshot = { val: () => value } as DataSnapshot
  for (const receive of fake.listeners.get(path) ?? []) receive(snapshot)
}

beforeEach(() => {
  fake.listeners.clear()
  fake.sets.length = 0
  fake.removes.length = 0
})

describe('OfficeAdapter', () => {
  test('parseOfficeSnapshot ignores malformed legacy payloads without throwing', () => {
    const parsed = parseOfficeSnapshot({
      poll: { broken: true },
      lunchPlaces: {
        bad: { id: 123 },
        good: {
          id: 'p1',
          name: 'TamJai',
          category: 'noodles',
          addedBy: 'u1',
          updatedAt: 1000,
        },
      },
      kudos: {
        bad: { fromUid: 'u1' },
      },
    })

    expect(parsed.poll).toBeNull()
    expect(parsed.lunchPlaces).toHaveLength(1)
    expect(parsed.lunchPlaces[0]?.name).toBe('TamJai')
    expect(parsed.kudos).toEqual([])
  })

  test('rapid concurrent clapBell calls monotonically increment counts before snapshot echo', async () => {
    const adapter = new OfficeAdapter({} as Database, { uid: 'u-me', now: () => 50_000 })
    adapter.start()

    await Promise.all([
      adapter.clapBell('bell-1'),
      adapter.clapBell('bell-1'),
      adapter.clapBell('bell-1'),
    ])

    const counts = fake.sets
      .filter((entry) => entry.path === 'office/bellClaps/u-me')
      .map((entry) => (entry.value as { count: number }).count)

    expect(counts).toEqual([1, 2, 3])
    await adapter.stop()
  })

  test('sendKudos prunes all overflow entries beyond maxKudosEntries even when RTDB held extra entries', async () => {
    const adapter = new OfficeAdapter({} as Database, { uid: 'u-me', now: () => 200_000 })
    adapter.start()

    const totalExisting = OFFICE_LIMITS.maxKudosEntries + 2
    const rawKudos: Record<string, unknown> = {}
    for (let i = 1; i <= totalExisting; i += 1) {
      rawKudos[`k-${i}`] = {
        id: `k-${i}`,
        fromUid: 'u-other',
        toUid: 'u-bob',
        badge: 'clutch',
        message: `Thanks ${i}`,
        createdAt: 100_000 + i * 100,
      }
    }
    deliver('office', { kudos: rawKudos })

    await adapter.sendKudos({ toUid: 'u-bob', badge: 'shipped', message: 'New note!' })

    expect(fake.removes).toContain('office/kudos/k-1')
    expect(fake.removes).toContain('office/kudos/k-2')
    expect(fake.removes).toContain('office/kudos/k-3')
    await adapter.stop()
  })
})
