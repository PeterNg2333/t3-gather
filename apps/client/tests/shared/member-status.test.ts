import { describe, expect, test } from 'vitest'
import { MemberDocSchema } from '@/shared/data/member.dto.ts'

const member = {
  displayName: 'Alice',
  avatar: { presetId: 'default' },
  createdAt: 1,
  updatedAt: 1,
}

describe('member personal status', () => {
  test('keeps a short status and accepts legacy profiles without one', () => {
    expect(MemberDocSchema.parse({ ...member, statusText: 'Working on the garden' })).toMatchObject(
      {
        statusText: 'Working on the garden',
      },
    )
    expect(MemberDocSchema.safeParse(member).success).toBe(true)
    expect(MemberDocSchema.parse({ ...member, statusText: '' }).statusText).toBe('')
  })

  test('rejects status text longer than 80 characters or a non-string value', () => {
    expect(MemberDocSchema.safeParse({ ...member, statusText: 'x'.repeat(80) }).success).toBe(true)
    expect(MemberDocSchema.safeParse({ ...member, statusText: 'x'.repeat(81) }).success).toBe(false)
    expect(MemberDocSchema.safeParse({ ...member, statusText: false }).success).toBe(false)
  })
})
