import { describe, expect, test } from 'vitest'
import { combineUsage, usageBetween, type Reading } from '#e2e/budget/support/usage.ts'

const wire = (received: number, assets: number) => ({
  connections: 1,
  receivedByPath: { pos: received },
  sentByPath: { relay: received / 2 },
  assetBytes: assets,
  assetRequests: assets > 0 ? 1 : 0,
})

const reading = (at: number, reads: number, docBytes: number, received: number): Reading => ({
  at,
  firestore: { reads, writes: reads > 0 ? 1 : 0, deletes: 0, listeners: 2, docBytes },
  wire: wire(received, received * 10),
})

describe('budget usage records', () => {
  test('a span keeps only the growth between two readings and records the action count', () => {
    const usage = usageBetween(
      { scenario: 'farm-fanout', crowd: 10, actions: 10 },
      reading(1_000, 4, 100, 40),
      reading(6_000, 14, 2_100, 100),
    )
    expect(usage).toMatchObject({
      scenario: 'farm-fanout',
      crowd: 10,
      actions: 10,
      durationMs: 5_000,
      firestore: { reads: 10, writes: 0, deletes: 0, listeners: 0, docBytes: 2_000 },
      rtdb: { connections: 0, receivedByPath: { pos: 60 }, sentByPath: { relay: 30 } },
      hosting: { assetBytes: 600, assetRequests: 0 },
    })
  })

  test('combining two players adds every counter and keeps the longer duration', () => {
    const span = { scenario: 'arena-match' as const, crowd: 2 }
    const host = usageBetween(span, reading(0, 0, 0, 0), reading(9_000, 3, 50, 20))
    const guest = usageBetween(span, reading(0, 0, 0, 0), reading(7_000, 2, 30, 10))
    expect(combineUsage(host, guest)).toMatchObject({
      durationMs: 9_000,
      firestore: { reads: 5, writes: 2, listeners: 0, docBytes: 80 },
      rtdb: { connections: 0, receivedByPath: { pos: 30 }, sentByPath: { relay: 15 } },
      hosting: { assetBytes: 300, assetRequests: 2 },
    })
  })

  test('a negative span is rejected instead of being saved', () => {
    expect(() =>
      usageBetween(
        { scenario: 'cold-load', crowd: 3 },
        reading(0, 9, 0, 0),
        reading(1_000, 2, 0, 0),
      ),
    ).toThrow()
  })
})
