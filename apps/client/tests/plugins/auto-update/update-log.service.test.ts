import { describe, expect, test } from 'vitest'
import { createUpdateLogService, updateLogKey } from '@/plugins/auto-update/update-log.service.ts'

describe('update log read marker', () => {
  test('keeps unread releases separate by account and shows later releases', () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value)
      },
    }
    const notes = createUpdateLogService(storage)
    expect(notes.isUnread('alice', 'release-1')).toBe(true)
    notes.markRead('alice', 'release-1')
    expect(notes.isUnread('alice', 'release-1')).toBe(false)
    expect(notes.isUnread('bob', 'release-1')).toBe(true)
    expect(notes.isUnread('alice', 'release-2')).toBe(true)
    expect(createUpdateLogService(storage).isUnread('alice', 'release-1')).toBe(false)
    expect(values.get(updateLogKey('alice'))).toBe('release-1')
  })

  test('does not break startup when browser storage is blocked', () => {
    const notes = createUpdateLogService({
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    })
    expect(notes.isUnread('alice', 'release-1')).toBe(true)
    expect(() => notes.markRead('alice', 'release-1')).not.toThrow()
    expect(notes.isUnread('alice', 'release-1')).toBe(false)
  })
})
