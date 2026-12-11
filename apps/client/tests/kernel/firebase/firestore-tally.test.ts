import { describe, expect, test } from 'vitest'
import { createTally } from '../../../e2e/budget/probe/firestore-tally.ts'

describe('Firestore budget snapshots', () => {
  test('counts transaction document bytes once and preserves its receiver and write chaining', async () => {
    const tally = createTally()
    const snapshot = { data: () => ({ text: '漢' }) }
    const transaction = {
      current: snapshot,
      get(id: string): Promise<typeof snapshot> {
        expect(id).toBe('row')
        return Promise.resolve(this.current)
      },
      set(): object {
        return this
      },
    }
    const tracked = tally.tracked(transaction)
    expect(await tracked.get('row')).toBe(snapshot)
    expect(tracked.set()).toBe(tracked)
    expect(tally.usage).toEqual({ reads: 1, writes: 1, deletes: 0, listeners: 0, docBytes: 14 })
  })

  test('counts missing and rejected reads without inventing payload bytes', async () => {
    const tally = createTally()
    await tally.read(async () => ({ data: () => undefined }))()
    const tracked = tally.tracked({
      get: async () => {
        throw new Error('offline')
      },
    })
    await expect(tracked.get()).rejects.toThrow('offline')
    expect(tally.usage).toEqual({ reads: 2, writes: 0, deletes: 0, listeners: 0, docBytes: 0 })
  })
})
