import { describe, expect, test } from 'vitest'
import { buildTeam, TeamDirectory } from '@/kernel/host/team.directory.ts'
import { createFakeSession, member } from './session.fixture.ts'

const IMAGE_URL = 'data:image/png;base64,aGVsbG8='

const libraryWith = (assetId: string) => ({
  slots: { '0': { id: assetId, name: 'Art', kind: 'avatar' as const, imageUrl: IMAGE_URL } },
  updatedAt: 2,
})

describe('TeamDirectory', () => {
  test('passes member revisions to bounded legacy presence discovery and clears them on sign-out', () => {
    const fake = createFakeSession('alice')
    const team = new TeamDirectory(fake.readable)
    fake.setMembers([{ id: 'bob', data: { ...member('Bob'), updatedAt: 42 } }])
    expect(fake.presence.setRosterMembers).toHaveBeenLastCalledWith([{ uid: 'bob', updatedAt: 42 }])
    fake.signOut()
    expect(fake.presence.setRosterMembers).toHaveBeenLastCalledWith([])
    team.dispose()
  })
  test('resolves an uploaded mount for teammates and ignores a deleted one', () => {
    const imageUrl = 'data:image/png;base64,aGVsbG8='
    const library = {
      slots: { '0': { id: 'mount-1', name: 'Dragon', kind: 'mount' as const, imageUrl } },
      updatedAt: 1,
    }
    const rider = {
      ...member('Bob'),
      avatar: { presetId: 'avatar-2', mountAssetId: 'mount-1' },
    }
    const [bob] = buildTeam([{ id: 'bob', data: rider }], {}, 'alice', new Map([['bob', library]]))
    expect(bob?.avatar.customMountImageUrl).toBe(imageUrl)
    const [deleted] = buildTeam([{ id: 'bob', data: rider }], {}, 'alice', new Map())
    expect(deleted?.avatar.customMountImageUrl).toBeUndefined()
    const [walker] = buildTeam([{ id: 'bob', data: member('Bob') }], {}, 'alice')
    expect(walker?.avatar).not.toHaveProperty('customMountImageUrl')
  })

  test('passes a saved character height and leaves it empty for older members', () => {
    const [bob, carol] = buildTeam(
      [
        { id: 'bob', data: { ...member('Bob'), appearanceHeightTiles: 0.8 } },
        { id: 'carol', data: member('Carol') },
      ],
      {},
      'alice',
    )
    expect(bob?.appearanceHeightTiles).toBe(0.8)
    expect(carol?.appearanceHeightTiles).toBeUndefined()
  })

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

  test('loads a legacy avatar library once with view interest and stops listening after it resolves', () => {
    const fake = createFakeSession('alice')
    const team = new TeamDirectory(fake.readable)
    const rider = { ...member('Bob'), avatar: { presetId: 'avatar-2', assetId: 'art-1' } }
    fake.setMembers([
      { id: 'alice', data: member('Alice') },
      { id: 'bob', data: rider },
    ])
    expect(fake.libraryWatches.map(({ id, interest }) => [id, interest])).toEqual([['bob', 'view']])
    const [watch] = fake.libraryWatches
    watch!.receive({ slots: {}, updatedAt: 1 })
    expect(watch!.stop).not.toHaveBeenCalled()
    watch!.receive(libraryWith('art-1'))
    expect(watch!.stop).toHaveBeenCalledTimes(1)
    expect(team.get().find(({ uid }) => uid === 'bob')?.avatar.customImageUrl).toBe(IMAGE_URL)

    fake.setMembers([
      { id: 'alice', data: { ...member('Alice'), statusText: 'Lunch' } },
      { id: 'bob', data: rider },
    ])
    expect(fake.libraryWatches).toHaveLength(1)
    expect(team.get().find(({ uid }) => uid === 'bob')?.avatar.customImageUrl).toBe(IMAGE_URL)
    team.dispose()
  })

  test('reloads a library only when the referenced assets change and drops members without art', () => {
    const fake = createFakeSession('alice')
    const team = new TeamDirectory(fake.readable)
    const withArt = (assetId: string) => ({
      ...member('Bob'),
      avatar: { presetId: 'avatar-2', assetId },
    })
    fake.setMembers([{ id: 'bob', data: withArt('art-1') }])
    fake.libraryWatches[0]!.receive(libraryWith('art-1'))
    fake.setMembers([{ id: 'bob', data: withArt('art-2') }])
    expect(fake.libraryWatches).toHaveLength(2)
    fake.setMembers([{ id: 'bob', data: withArt('art-3') }])
    expect(fake.libraryWatches[1]!.stop).toHaveBeenCalledTimes(1)
    expect(fake.libraryWatches).toHaveLength(3)
    fake.setMembers([{ id: 'bob', data: member('Bob') }])
    expect(fake.libraryWatches[2]!.stop).toHaveBeenCalledTimes(1)
    expect(team.get()[0]?.avatar).not.toHaveProperty('customImageUrl')
    team.dispose()
  })

  test('a failed library load falls back to the preset and is not retried', () => {
    const fake = createFakeSession('alice')
    const team = new TeamDirectory(fake.readable)
    const rider = { ...member('Bob'), avatar: { presetId: 'avatar-2', mountAssetId: 'm-1' } }
    fake.setMembers([{ id: 'bob', data: rider }])
    fake.libraryWatches[0]!.fail(new Error('permission-denied'))
    expect(fake.libraryWatches[0]!.stop).toHaveBeenCalledTimes(1)
    fake.setMembers([{ id: 'bob', data: rider }])
    expect(fake.libraryWatches).toHaveLength(1)
    expect(team.get()[0]?.avatar.customMountImageUrl).toBeUndefined()
    team.dispose()
  })

  test('sign-out stops pending library loads', () => {
    const fake = createFakeSession('alice')
    const team = new TeamDirectory(fake.readable)
    fake.setMembers([
      { id: 'bob', data: { ...member('Bob'), avatar: { presetId: 'a', assetId: 'x' } } },
    ])
    fake.signOut()
    expect(fake.libraryWatches[0]!.stop).toHaveBeenCalledTimes(1)
    team.dispose()
  })
})
