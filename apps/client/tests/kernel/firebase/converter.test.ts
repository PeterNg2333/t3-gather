import { serverTimestamp, Timestamp } from 'firebase/firestore'
import { describe, expect, test, vi } from 'vitest'
import { decodeDoc, encodeDoc } from '@/kernel/firebase/converter.helper.ts'
import { SERVER_TIME } from '@/kernel/ports/data.port.ts'
import { UserStateDocSchema } from '@/shared/data/conversation.dto.ts'
import { MemberDocSchema } from '@/shared/data/member.dto.ts'

describe('encodeDoc', () => {
  test('replaces SERVER_TIME at any depth and keeps other values', () => {
    const encoded = encodeDoc({
      displayName: 'Alice',
      updatedAt: SERVER_TIME,
      readCursors: { 'team-general': SERVER_TIME, old: 5 },
      tags: [SERVER_TIME, 'x'],
    })
    expect(encoded.displayName).toBe('Alice')
    expect(encoded.updatedAt).toEqual(serverTimestamp())
    expect(encoded.readCursors).toEqual({ 'team-general': serverTimestamp(), old: 5 })
    expect(encoded.tags).toEqual([serverTimestamp(), 'x'])
  })
})

describe('decodeDoc', () => {
  test('turns Timestamps into epoch milliseconds at any depth', () => {
    const decoded = decodeDoc(
      UserStateDocSchema,
      { readCursors: { 'team-general': Timestamp.fromMillis(1234) } },
      'userState/a',
    )
    expect(decoded).toEqual({ readCursors: { 'team-general': 1234 } })
  })

  test('returns null for a missing document', () => {
    expect(decodeDoc(MemberDocSchema, undefined, 'members/a')).toBeNull()
  })

  test('returns null and warns for an invalid document', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(decodeDoc(MemberDocSchema, { displayName: 3 }, 'members/a')).toBeNull()
    expect(warn).toHaveBeenCalledWith('Ignoring invalid document members/a', expect.any(Array))
    warn.mockRestore()
  })
})
