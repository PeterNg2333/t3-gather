import { describe, expect, test } from 'vitest'
import { UPDATE_LOG } from '@/plugins/auto-update/update-log.catalog.ts'
import { createUpdateLogService, updateLogKey } from '@/plugins/auto-update/update-log.service.ts'

describe('update log catalog', () => {
  test('lists unique release ids with strictly descending revisions so newer releases open for existing users', () => {
    const ids = new Set<string>()
    for (let index = 0; index < UPDATE_LOG.length; index += 1) {
      const current = UPDATE_LOG[index]!
      expect(ids.has(current.id)).toBe(false)
      ids.add(current.id)
      const previous = UPDATE_LOG[index + 1]
      if (previous) {
        expect(current.revision).toBeGreaterThan(previous.revision)
      }
    }
  })
})

describe('update log read marker', () => {
  test('an older tab cannot make an acknowledged newer release unread again', () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value)
      },
    }
    const notes = createUpdateLogService(storage)
    notes.markRead('alice', 'new-release', 2)
    notes.markRead('alice', 'old-release', 1)
    expect(notes.isUnread('alice', 'new-release', 2)).toBe(false)
    expect(notes.isUnread('alice', 'old-release', 1)).toBe(false)
    expect(createUpdateLogService(storage).isUnread('alice', 'new-release', 2)).toBe(false)
    expect(notes.isUnread('alice', 'future-release', 3)).toBe(true)
  })
  test('keeps unread releases separate by account and shows later releases', () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value)
      },
    }
    const notes = createUpdateLogService(storage)
    expect(notes.isUnread('alice', 'release-1', 1)).toBe(true)
    notes.markRead('alice', 'release-1', 1)
    expect(notes.isUnread('alice', 'release-1', 1)).toBe(false)
    expect(notes.isUnread('bob', 'release-1', 1)).toBe(true)
    expect(notes.isUnread('alice', 'release-2', 2)).toBe(true)
    expect(createUpdateLogService(storage).isUnread('alice', 'release-1', 1)).toBe(false)
    expect(JSON.parse(values.get(updateLogKey('alice'))!)).toEqual({
      releaseId: 'release-1',
      revision: 1,
    })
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
    expect(notes.isUnread('alice', 'release-1', 1)).toBe(true)
    expect(() => notes.markRead('alice', 'release-1', 1)).not.toThrow()
    expect(notes.isUnread('alice', 'release-1', 1)).toBe(false)
  })
})
