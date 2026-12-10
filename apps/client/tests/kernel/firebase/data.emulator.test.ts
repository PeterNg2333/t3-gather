import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import { FirestoreAdapter } from '@/kernel/firebase/firestore.adapter.ts'
import { SharedFeedRegistry } from '@/kernel/host/feed.registry.ts'
import {
  SERVER_TIME,
  type DataPort,
  type StoredDoc,
  type WriteDoc,
} from '@/kernel/ports/data.port.ts'
import type { InvitationDoc } from '@/shared/data/game.dto.ts'
import type { MemberDoc } from '@/shared/data/member.dto.ts'
import { canonicalDmId } from '@/shared/helpers/index.ts'
import { createUpdateLogService } from '@/plugins/auto-update/update-log.service.ts'
import { createTestClient, signInTestUser, waitFor, type TestUserName } from './emulator.helper.ts'

interface Player {
  client: FirebaseClient
  data: DataPort
  uid: string
}

interface Counter {
  count: number
}

const players: Partial<Record<TestUserName, Player>> = {}

const player = (name: TestUserName): Player => {
  const found = players[name]
  if (!found) {
    throw new Error(`${name} is not signed in`)
  }
  return found
}

const memberFor = (name: string): WriteDoc<'members'> => ({
  displayName: name,
  avatar: { presetId: 'default' },
  createdAt: SERVER_TIME,
  updatedAt: SERVER_TIME,
})

beforeAll(async () => {
  const names: TestUserName[] = ['alice', 'bob', 'carol', 'mallory']
  await Promise.all(
    names.map(async (name) => {
      const client = createTestClient(`data-${name}`)
      const uid = await signInTestUser(client, name)
      const { firestore } = await client.connectData()
      const data = new FirestoreAdapter(firestore, {
        player: () => ({ uid, displayName: name, avatar: { presetId: 'default' } }),
        now: () => Date.now(),
      })
      players[name] = { client, data, uid }
    }),
  )
})

afterAll(() => Promise.all(Object.values(players).map((entry) => entry.client.dispose())))

describe('FirestoreAdapter between two teammates', () => {
  test('a member profile written by Alice reaches Bob with server timestamps as ms', async () => {
    const alice = player('alice')
    const ref = { collection: 'members', id: alice.uid } as const
    await alice.data.transact(async (transaction) => {
      if (await transaction.get(ref)) {
        transaction.merge(ref, { displayName: 'Alice', updatedAt: SERVER_TIME })
      } else {
        transaction.set(ref, memberFor('Alice'))
      }
    })
    let members: readonly StoredDoc<MemberDoc>[] = []
    const stop = player('bob').data.watchQuery(
      { collection: 'members' },
      (docs) => {
        members = docs
      },
      (error) => {
        throw error
      },
    )
    await waitFor(() => members.some((entry) => entry.id === alice.uid))
    stop()
    const profile = members.find((entry) => entry.id === alice.uid)?.data
    expect(profile?.displayName).toBe('Alice')
    expect(profile?.createdAt).toBeGreaterThan(0)
  })

  test('read cursors merge per conversation', async () => {
    const alice = player('alice')
    const ref = { collection: 'userState', id: alice.uid } as const
    await alice.data.set(ref, { readCursors: {} })
    await alice.data.merge(ref, { readCursors: { 'team-general': SERVER_TIME } })
    await alice.data.merge(ref, { readCursors: { other: 5 } })
    let cursors: Record<string, number> = {}
    const stop = alice.data.watchDoc(
      ref,
      (doc) => {
        cursors = doc?.readCursors ?? {}
      },
      (error) => {
        throw error
      },
    )
    await waitFor(() => Object.keys(cursors).length === 2)
    stop()
    expect(cursors.other).toBe(5)
    expect(cursors['team-general']).toBeGreaterThan(0)
  })

  test('update read state reaches another device and preserves concurrent chat cursors', async () => {
    const alice = player('alice')
    const ref = { collection: 'userState', id: alice.uid } as const
    const storage = () => ({ getItem: () => null, setItem: () => {} })
    const first = createUpdateLogService(storage())
    const second = createUpdateLogService(storage())
    let snapshots = 0
    const stop = second.watch(
      alice.data,
      alice.uid,
      () => {
        snapshots++
      },
      (error) => {
        throw error
      },
    )
    await waitFor(() => snapshots > 0)
    try {
      expect(second.isUnread(alice.uid, 'release-shared', 2)).toBe(true)
      await Promise.all([
        first.saveRead(alice.data, alice.uid, 'release-shared', 2),
        alice.data.merge(ref, { readCursors: { 'concurrent-chat': 10 } }),
      ])
      await waitFor(() => !second.isUnread(alice.uid, 'release-shared', 2))
      const saved = await alice.data.transact((transaction) => transaction.get(ref))
      expect(saved?.readCursors['concurrent-chat']).toBe(10)
      expect(saved?.updateLogRead).toEqual({ releaseId: 'release-shared', revision: 2 })
      await first.saveRead(alice.data, alice.uid, 'old-release', 1)
      expect(
        (await alice.data.transact((transaction) => transaction.get(ref)))?.updateLogRead,
      ).toEqual(saved?.updateLogRead)
      expect(second.isUnread(alice.uid, 'next-release', 3)).toBe(true)
      await expect(
        player('bob').data.merge(ref, { updateLogRead: { releaseId: 'forged', revision: 3 } }),
      ).rejects.toMatchObject({ code: 'permission-denied' })
      await expect(
        alice.data.merge(ref, { updateLogRead: { releaseId: 'x'.repeat(101), revision: 3 } }),
      ).rejects.toMatchObject({ code: 'permission-denied' })
      await expect(
        alice.data.update(ref, { updateLogRead: { releaseId: 'old-release', revision: 1 } }),
      ).rejects.toMatchObject({ code: 'permission-denied' })
    } finally {
      stop()
    }
  })

  test('profile updates replace the avatar map while preserving the stored creation timestamp', async () => {
    const alice = player('alice')
    const ref = { collection: 'members', id: alice.uid } as const
    const before = await alice.data.transact((transaction) => transaction.get(ref))
    await alice.data.update(ref, {
      avatar: { presetId: 'avatar-1', assetId: 'avatar-asset' },
      updatedAt: SERVER_TIME,
    })
    const custom = await player('bob').data.transact((transaction) => transaction.get(ref))
    expect(custom?.avatar.assetId).toBe('avatar-asset')
    await alice.data.update(ref, { avatar: { presetId: 'avatar-2' }, updatedAt: SERVER_TIME })
    const restored = await player('bob').data.transact((transaction) => transaction.get(ref))
    expect(restored?.avatar).toEqual({ presetId: 'avatar-2' })
    expect(restored?.createdAt).toBe(before?.createdAt)
  })

  test('an invitation from Alice can be accepted by Bob only', async () => {
    const [alice, bob] = [player('alice'), player('bob')]
    const inviteId = await alice.data.add(
      { collection: 'invitations' },
      {
        fromUid: alice.uid,
        toUid: bob.uid,
        gameId: 'gomoku',
        roomId: 'main',
        status: 'pending',
        createdAt: SERVER_TIME,
      },
    )
    let pending: readonly StoredDoc<InvitationDoc>[] = []
    const stop = bob.data.watchQuery(
      {
        collection: 'invitations',
        where: [
          { field: 'toUid', op: '==', value: bob.uid },
          { field: 'status', op: '==', value: 'pending' },
        ],
      },
      (docs) => {
        pending = docs
      },
      (error) => {
        throw error
      },
    )
    await waitFor(() => pending.some((entry) => entry.id === inviteId))
    const ref = { collection: 'invitations', id: inviteId } as const
    await expect(alice.data.merge(ref, { status: 'accepted' })).rejects.toMatchObject({
      code: 'permission-denied',
    })
    await bob.data.merge(ref, { status: 'accepted' })
    await waitFor(() => pending.every((entry) => entry.id !== inviteId))
    stop()
  })

  test('a DM and its first message are written atomically and stay private', async () => {
    const [alice, bob, carol] = [player('alice'), player('bob'), player('carol')]
    const conversationId = canonicalDmId(alice.uid, bob.uid)
    const messageId = alice.data.newId()
    await alice.data.batch((writer) => {
      writer.set(
        { collection: 'conversations', id: conversationId },
        {
          type: 'dm',
          participantIds: [alice.uid, bob.uid],
          lastMessageText: 'hi',
          lastMessageAt: SERVER_TIME,
        },
      )
      writer.set(
        { collection: 'messages', parentId: conversationId, id: messageId },
        { senderId: alice.uid, body: 'hi', createdAt: SERVER_TIME },
      )
    })
    const bobView = await bob.data.transact((transaction) =>
      transaction.get({ collection: 'messages', parentId: conversationId, id: messageId }),
    )
    expect(bobView?.body).toBe('hi')
    for (const outsider of [carol, player('mallory')]) {
      await expect(
        outsider.data.transact((transaction) =>
          transaction.get({ collection: 'conversations', id: conversationId }),
        ),
      ).rejects.toMatchObject({ code: 'permission-denied' })
    }
  })

  test('concurrent game room turns never lose an update', async () => {
    const [alice, bob] = [player('alice'), player('bob')]
    const roomId = `race-${Date.now()}`
    const rooms = [alice, bob].map((entry) => entry.data.openGameRoom<Counter>('gomoku', roomId))
    const increment = (state: Counter | null): Counter => ({ count: (state?.count ?? 0) + 1 })
    await Promise.all(
      rooms.flatMap((room) => Array.from({ length: 5 }, () => room.transact(increment))),
    )
    const latest = await alice.data.transact((transaction) =>
      transaction.get({ collection: 'gameRooms', id: `gomoku__${roomId}` }),
    )
    expect(latest?.revision).toBe(10)
    expect(latest?.state).toEqual({ count: 10 })
    expect([alice.uid, bob.uid]).toContain(latest?.updatedBy)
  })

  test('a non-allowlisted account cannot write a profile', async () => {
    const mallory = player('mallory')
    await expect(
      mallory.data.set({ collection: 'members', id: mallory.uid }, memberFor('Mallory')),
    ).rejects.toMatchObject({ code: 'permission-denied' })
  })

  test('game room IDs are validated before any network call', () => {
    expect(() => player('alice').data.openGameRoom('gomoku', 'bad room')).toThrow(/room ID/)
  })

  test('two watchers of one document share one listener, and sign-out leaves none', async () => {
    const alice = player('alice')
    const { firestore } = await alice.client.connectData()
    const feeds = new SharedFeedRegistry()
    const data = new FirestoreAdapter(firestore, {
      player: () => ({ uid: alice.uid, displayName: 'Alice', avatar: { presetId: 'default' } }),
      now: () => Date.now(),
      feeds,
    })
    const ref = { collection: 'userState', id: alice.uid } as const
    await data.merge(ref, { readCursors: { shared: 1 } })
    const seen: number[][] = [[], []]
    const fail = (error: Error) => {
      throw error
    }
    const stops = seen.map((values) =>
      data.watchDoc(ref, (doc) => values.push(doc?.readCursors.shared ?? 0), fail, 'view'),
    )
    await waitFor(() => seen.every((values) => values.includes(1)))
    expect(feeds.stats()).toEqual({ feeds: 1, listeners: 1, watchers: 2 })
    await data.merge(ref, { readCursors: { shared: 2 } })
    await waitFor(() => seen.every((values) => values.includes(2)))
    stops[0]!()
    expect(feeds.stats().listeners).toBe(1)
    feeds.dispose()
    expect(feeds.stats()).toEqual({ feeds: 0, listeners: 0, watchers: 0 })
    stops[1]!()
  })

  test('a rejected shared query reaches every watcher', async () => {
    const mallory = player('mallory')
    const failures = await Promise.all(
      [0, 1].map(
        () =>
          new Promise<Error>((resolve) => {
            mallory.data.watchQuery({ collection: 'members' }, () => {}, resolve)
          }),
      ),
    )
    expect(failures.map((error) => (error as { code?: string }).code)).toEqual([
      'permission-denied',
      'permission-denied',
    ])
  })
})
