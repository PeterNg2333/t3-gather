import { describe, expect, expectTypeOf, test } from 'vitest'
import { SERVER_TIME, type WriteDoc } from '@/kernel/sdk.ts'
import { UserStateDocSchema } from '@/shared/data/conversation.dto.ts'
import { GameRoomDocSchema, InvitationDocSchema } from '@/shared/data/game.dto.ts'
import { MemberDocSchema } from '@/shared/data/member.dto.ts'
import { PositionSampleSchema, UserStatusSchema } from '@/shared/data/presence.dto.ts'

const member = {
  displayName: 'Alice',
  avatar: { presetId: 'default', tint: '#fbbf24', pattern: 'stripes' },
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
}

describe('document schemas', () => {
  test('accept a valid member and strip unknown fields', () => {
    const parsed = MemberDocSchema.parse({ ...member, email: 'alice@example.com' })
    expect(parsed).toEqual(member)
  })

  test('reject a member with a bad tint or an empty name', () => {
    expect(MemberDocSchema.safeParse({ ...member, displayName: '' }).success).toBe(false)
    const badTint = { ...member, avatar: { presetId: 'default', tint: 'red' } }
    expect(MemberDocSchema.safeParse(badTint).success).toBe(false)
  })

  test('game rooms need a valid room ID and a positive integer revision', () => {
    const room = {
      gameId: 'gomoku',
      roomId: 'room-1',
      schemaVersion: 1,
      revision: 1,
      updatedAt: 0,
      updatedBy: 'uid-a',
      state: { board: [] },
    }
    expect(GameRoomDocSchema.safeParse(room).success).toBe(true)
    expect(GameRoomDocSchema.safeParse({ ...room, roomId: 'room 1' }).success).toBe(false)
    expect(GameRoomDocSchema.safeParse({ ...room, revision: 0 }).success).toBe(false)
  })

  test('invitations accept only known statuses', () => {
    const invitation = {
      fromUid: 'a',
      toUid: 'b',
      gameId: 'gomoku',
      roomId: 'main',
      status: 'pending',
      createdAt: 0,
    }
    expect(InvitationDocSchema.safeParse(invitation).success).toBe(true)
    expect(InvitationDocSchema.safeParse({ ...invitation, status: 'maybe' }).success).toBe(false)
  })

  test('read cursors are epoch milliseconds per conversation', () => {
    expect(UserStateDocSchema.safeParse({ readCursors: { 'team-general': 5 } }).success).toBe(true)
    expect(UserStateDocSchema.safeParse({ readCursors: { x: 'yesterday' } }).success).toBe(false)
  })

  test('update read markers are bounded and old chat state remains readable', () => {
    const state = { readCursors: { 'team-general': 5 } }
    expect(UserStateDocSchema.parse(state)).toEqual(state)
    expect(
      UserStateDocSchema.parse({
        ...state,
        updateLogRead: { releaseId: 'release-1', revision: 1 },
      }),
    ).toMatchObject({
      updateLogRead: { releaseId: 'release-1', revision: 1 },
    })
    expect(
      UserStateDocSchema.safeParse({ ...state, updateLogRead: { releaseId: '', revision: 1 } })
        .success,
    ).toBe(false)
    expect(
      UserStateDocSchema.safeParse({
        ...state,
        updateLogRead: { releaseId: 'x'.repeat(101), revision: 1 },
      }).success,
    ).toBe(false)
  })
})

describe('realtime schemas', () => {
  test('user status allows lobby and game sessions', () => {
    const status = {
      lastSeen: 10,
      sessions: {
        'tab-1': { location: { area: 'lobby' }, lastSeen: 10 },
        'tab-2': { location: { area: 'game', gameId: 'gomoku', roomId: 'main' }, lastSeen: 11 },
      },
    }
    expect(UserStatusSchema.safeParse(status).success).toBe(true)
    const gameWithoutRoom = { sessions: { t: { location: { area: 'game' }, lastSeen: 1 } } }
    expect(UserStatusSchema.safeParse(gameWithoutRoom).success).toBe(false)
  })

  test('position samples use compact keys and known facings', () => {
    const sample = { x: 3, y: 4, f: 'left', m: true, t: 99 }
    expect(PositionSampleSchema.safeParse(sample).success).toBe(true)
    expect(PositionSampleSchema.safeParse({ ...sample, f: 'north' }).success).toBe(false)
  })
})

describe('write types', () => {
  test('timestamps accept the server-time sentinel', () => {
    expectTypeOf(SERVER_TIME).toExtend<WriteDoc<'members'>['createdAt']>()
    expectTypeOf(SERVER_TIME).toExtend<WriteDoc<'userState'>['readCursors'][string]>()
  })
})
