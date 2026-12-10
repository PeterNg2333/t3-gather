import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import { FirestoreAdapter } from '@/kernel/firebase/firestore.adapter.ts'
import { SERVER_TIME } from '@/kernel/ports/data.port.ts'
import { headerFor, totalUnread, unreadCount } from '@/plugins/chat/chat.helper.ts'
import { createChatService } from '@/plugins/chat/chat.service.ts'
import type { ChatAccount, ChatService } from '@/plugins/chat/types.ts'
import { canonicalDmId, readableOf } from '@/shared/helpers/index.ts'
import type { KernelEvents } from '@/shared/types.ts'
import {
  createTestClient,
  signInTestUser,
  waitFor,
  type TestUserName,
} from '@tests/kernel/firebase/emulator.helper.ts'

type Said = KernelEvents['chat:said']

interface ChatRun {
  chat: ChatService
  said: Said[]
  errors: Error[]
}

interface Person extends ChatRun {
  client: FirebaseClient
  account: ChatAccount
  uid: string
}

const GENERAL = 'team-general'
const people: Partial<Record<TestUserName, Person>> = {}

const person = (name: TestUserName): Person => {
  const found = people[name]
  if (!found) {
    throw new Error(`${name} has not joined`)
  }
  return found
}

const startChat = (account: ChatAccount): ChatRun => {
  const said: Said[] = []
  const errors: Error[] = []
  const chat = createChatService({
    account: readableOf<ChatAccount | null>(account),
    onSaid: (entry) => said.push(entry),
    onError: (error) => errors.push(error),
  })
  return { chat, said, errors }
}

const hasMessage = (run: ChatRun, conversationId: string, body: string): boolean =>
  run.chat.get().feeds[conversationId]?.some((message) => message.body === body) ?? false

beforeAll(async () => {
  const names: TestUserName[] = ['alice', 'bob', 'carol']
  await Promise.all(
    names.map(async (name) => {
      const client = createTestClient(`chat-${name}`)
      const uid = await signInTestUser(client, name)
      const { firestore } = await client.connectData()
      const me = { uid, displayName: name, avatar: { presetId: 'default' } }
      const data = new FirestoreAdapter(firestore, { player: () => me, now: () => Date.now() })
      const account = { me, data }
      people[name] = { client, account, uid, ...startChat(account) }
    }),
  )
  await waitFor(() => names.every((name) => person(name).chat.get().feeds[GENERAL] !== undefined))
})

afterAll(async () => {
  for (const { chat, client } of Object.values(people)) {
    chat.dispose()
    await client.dispose()
  }
})

describe('chat service between teammates', () => {
  test('#general messages arrive live and are announced once, never from history', async () => {
    const [alice, bob] = [person('alice'), person('bob')]
    await alice.chat.send(GENERAL, 'Hello team')
    await waitFor(
      () => hasMessage(bob, GENERAL, 'Hello team') && hasMessage(alice, GENERAL, 'Hello team'),
    )
    expect(bob.said).toEqual([{ uid: alice.uid, text: 'Hello team', at: expect.any(Number) }])
    expect(alice.said.map((entry) => entry.text)).toEqual(['Hello team'])

    const late = startChat(bob.account)
    await waitFor(() => hasMessage(late, GENERAL, 'Hello team'))
    expect(late.said).toEqual([])
    late.chat.dispose()
  })

  test('unread #general messages count up for others, never for the sender, and clear when read', async () => {
    const [alice, bob] = [person('alice'), person('bob')]
    await alice.chat.send(GENERAL, 'one')
    await alice.chat.send(GENERAL, 'two')
    await waitFor(
      () => hasMessage(bob, GENERAL, 'two') && bob.chat.get().general?.lastMessageText === 'two',
    )
    expect(unreadCount(bob.chat.get(), GENERAL)).toBe(3)
    expect(unreadCount(alice.chat.get(), GENERAL)).toBe(0)

    bob.chat.select(GENERAL)
    bob.chat.setVisible(true)
    await waitFor(() => unreadCount(bob.chat.get(), GENERAL) === 0)
    expect(bob.chat.get().cursors[GENERAL]).toBe(bob.chat.get().general?.lastMessageAt)
    bob.chat.setVisible(false)
    bob.chat.select(null)
  })

  test('a DM starts on the first message and is unread only for the recipient', async () => {
    const [alice, bob] = [person('alice'), person('bob')]
    const dmId = canonicalDmId(alice.uid, bob.uid)
    alice.chat.openDm(bob.uid)
    expect(alice.chat.get().selectedId).toBe(dmId)

    await alice.chat.send(dmId, 'hi bob')
    await waitFor(() => {
      const header = alice.chat.get().dms[dmId]
      return (
        hasMessage(bob, dmId, 'hi bob') &&
        header?.lastMessageText === 'hi bob' &&
        header.lastSenderId === alice.uid
      )
    })
    await expect.poll(() => unreadCount(bob.chat.get(), dmId), { timeout: 10_000 }).toBe(1)
    expect(bob.chat.get().dms[dmId]?.participantIds.toSorted()).toEqual(
      [alice.uid, bob.uid].toSorted(),
    )
    expect(totalUnread(alice.chat.get())).toBe(0)

    await bob.chat.send(dmId, 'hi alice')
    await waitFor(() => {
      const header = bob.chat.get().dms[dmId]
      return (
        hasMessage(alice, dmId, 'hi alice') &&
        header?.lastMessageText === 'hi alice' &&
        header.lastSenderId === bob.uid
      )
    })
    await expect.poll(() => unreadCount(alice.chat.get(), dmId), { timeout: 10_000 }).toBe(1)
    expect(unreadCount(bob.chat.get(), dmId)).toBe(0)

    alice.chat.setVisible(true)
    await waitFor(() => unreadCount(alice.chat.get(), dmId) === 0)
    expect(hasMessage(alice, dmId, 'hi alice')).toBe(true)
    alice.chat.setVisible(false)
  })

  test('carol can neither read nor write the alice and bob DM', async () => {
    const [alice, bob, carol] = [person('alice'), person('bob'), person('carol')]
    const dmId = canonicalDmId(alice.uid, bob.uid)
    const failure = await new Promise<Error>((resolve) => {
      carol.account.data.watchQuery({ collection: 'messages', parentId: dmId }, () => {}, resolve)
    })
    expect(failure).toMatchObject({ code: 'permission-denied' })
    await expect(carol.chat.send(dmId, 'let me in')).rejects.toMatchObject({
      code: 'permission-denied',
    })
    expect(carol.chat.get().dms[dmId]).toBeUndefined()
  })

  test('a message needs a matching header update and a bounded body', async () => {
    const alice = person('alice')
    const { data } = alice.account
    await expect(
      data.add(
        { collection: 'messages', parentId: GENERAL },
        { senderId: alice.uid, body: 'no header', createdAt: SERVER_TIME },
      ),
    ).rejects.toMatchObject({ code: 'permission-denied' })
    const body = 'x'.repeat(2001)
    await expect(
      data.batch((writer) => {
        writer.set(
          { collection: 'conversations', id: GENERAL },
          headerFor(GENERAL, alice.uid, body),
        )
        writer.set(
          { collection: 'messages', parentId: GENERAL, id: data.newId() },
          { senderId: alice.uid, body, createdAt: SERVER_TIME },
        )
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(alice.chat.send(GENERAL, body)).rejects.toThrow(/limited/)
  })

  test('no listener failed along the way', () => {
    for (const name of ['alice', 'bob', 'carol'] as const) {
      expect(person(name).errors).toEqual([])
    }
  })
})
