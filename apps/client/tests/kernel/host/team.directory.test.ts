import { describe, expect, test } from 'vitest'
import { TeamDirectory } from '@/kernel/host/team.directory.ts'
import { createFakeSession, member } from './session.fixture.ts'

describe('TeamDirectory', () => {
  test('merges members with presence and sorts self, online, then by name', () => {
    const fake = createFakeSession('alice')
    const team = new TeamDirectory(fake.readable)
    fake.setMembers([
      { id: 'carol', data: member('Carol') },
      { id: 'alice', data: member('Alice') },
      { id: 'bob', data: member('Bob') },
      { id: 'dave', data: member('Dave') },
    ])
    fake.setRoster({
      dave: {
        uid: 'dave',
        online: true,
        sessionCount: 1,
        location: { area: 'game', gameId: 'qq-farm', roomId: 'team-farm' },
        lastSeen: 5,
        t3Active: true,
      },
    })

    expect(team.get().map(({ uid, online, isSelf }) => [uid, online, isSelf])).toEqual([
      ['alice', false, true],
      ['dave', true, false],
      ['bob', false, false],
      ['carol', false, false],
    ])
    expect(team.get()[1]?.location).toEqual({
      area: 'game',
      gameId: 'qq-farm',
      roomId: 'team-farm',
    })
    expect(team.get()[1]?.t3Active).toBe(true)
    expect(team.get()[0]?.t3Active).toBe(false)
  })

  test('clears the team and stops listening on sign-out', () => {
    const fake = createFakeSession()
    const team = new TeamDirectory(fake.readable)
    fake.setMembers([{ id: 'alice', data: member('Alice') }])
    expect(team.get()).toHaveLength(1)

    fake.signOut()
    expect(team.get()).toEqual([])
    expect(fake.stopMembers).toHaveBeenCalledTimes(1)
  })

  test('publishes personal status changes independently of connection presence', () => {
    const fake = createFakeSession('alice')
    const team = new TeamDirectory(fake.readable)
    fake.setMembers([{ id: 'alice', data: member('Alice') }])
    expect(team.get()[0]).toMatchObject({ statusText: '', online: false })

    fake.setMembers([{ id: 'alice', data: { ...member('Alice'), statusText: 'Back after lunch' } }])
    expect(team.get()[0]).toMatchObject({ statusText: 'Back after lunch', online: false })

    fake.setMembers([{ id: 'alice', data: { ...member('Alice'), statusText: '' } }])
    expect(team.get()[0]).toMatchObject({ statusText: '', online: false })
    expect(fake.stopMembers).not.toHaveBeenCalled()
    team.dispose()
  })

  test('carries a member appearance reference without changing legacy members', () => {
    const fake = createFakeSession('alice')
    const team = new TeamDirectory(fake.readable)
    const appearanceRef = {
      source: 'official' as const,
      packageId: 'studio-avatar-one',
      versionId: 'v1',
    }
    fake.setMembers([
      { id: 'alice', data: member('Alice') },
      { id: 'bob', data: { ...member('Bob'), appearanceRef } },
    ])
    expect(team.get().find(({ uid }) => uid === 'bob')?.appearanceRef).toEqual(appearanceRef)
    expect(team.get().find(({ uid }) => uid === 'alice')?.appearanceRef).toBeUndefined()
    team.dispose()
  })
})
