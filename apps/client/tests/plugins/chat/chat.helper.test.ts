import { describe, expect, test } from 'vitest'
import { SERVER_TIME, type ConversationDoc, type Teammate } from '@/kernel/sdk.ts'
import {
  freshMessages,
  headerFor,
  summarizeConversations,
  totalUnread,
  unreadCount,
  wantedFeeds,
} from '@/plugins/chat/chat.helper.ts'
import type { ChatMessage, ChatState } from '@/plugins/chat/types.ts'
import { canonicalDmId } from '@/shared/helpers/index.ts'

const GENERAL = 'team-general'

const teammate = (uid: string, online = false): Teammate => ({
  uid,
  displayName: uid.toUpperCase(),
  avatar: { presetId: 'default' },
  online,
  location: null,
  isSelf: uid === 'alice',
})

const header = (lastSenderId: string, lastMessageAt: number): ConversationDoc => ({
  type: 'dm',
  participantIds: [],
  lastMessageText: `from ${lastSenderId}`,
  lastMessageAt,
  lastSenderId,
})

const message = (id: string, senderId: string, createdAt: number): ChatMessage => ({
  id,
  senderId,
  body: id,
  createdAt,
})

const stateOf = (patch: Partial<ChatState>): ChatState => ({
  me: 'alice',
  general: null,
  dms: {},
  cursors: {},
  feeds: {},
  selectedId: null,
  visible: false,
  ...patch,
})

describe('unread math', () => {
  test('counts teammate messages after the read cursor', () => {
    const state = stateOf({
      general: header('bob', 30),
      cursors: { [GENERAL]: 10 },
      feeds: {
        [GENERAL]: [
          message('old', 'bob', 10),
          message('new-1', 'bob', 20),
          message('own', 'alice', 25),
          message('new-2', 'carol', 30),
        ],
      },
    })
    expect(unreadCount(state, GENERAL)).toBe(2)
  })

  test('never counts a conversation whose latest message is my own', () => {
    const state = stateOf({
      general: header('alice', 30),
      feeds: { [GENERAL]: [message('theirs', 'bob', 20), message('mine', 'alice', 30)] },
    })
    expect(unreadCount(state, GENERAL)).toBe(0)
  })

  test('clears once the cursor reaches the latest message', () => {
    const state = stateOf({
      general: header('bob', 30),
      cursors: { [GENERAL]: 30 },
      feeds: { [GENERAL]: [message('seen', 'bob', 30)] },
    })
    expect(unreadCount(state, GENERAL)).toBe(0)
  })

  test('shows at least one unread while the messages are still loading', () => {
    const dmId = canonicalDmId('alice', 'bob')
    expect(unreadCount(stateOf({ dms: { [dmId]: header('bob', 5) } }), dmId)).toBe(1)
  })

  test('totals unread messages across #general and every DM', () => {
    const bobDm = canonicalDmId('alice', 'bob')
    const carolDm = canonicalDmId('alice', 'carol')
    const state = stateOf({
      general: header('bob', 20),
      dms: { [bobDm]: header('bob', 40), [carolDm]: header('alice', 50) },
      cursors: { [GENERAL]: 10 },
      feeds: {
        [GENERAL]: [message('g', 'bob', 20)],
        [bobDm]: [message('b1', 'bob', 30), message('b2', 'bob', 40)],
      },
    })
    expect(totalUnread(state)).toBe(3)
  })
})

describe('conversation list', () => {
  test('puts #general first, then DMs by latest activity, then the team order', () => {
    const team = [
      teammate('alice', true),
      teammate('dave', true),
      teammate('bob'),
      teammate('carol'),
    ]
    const state = stateOf({
      general: header('bob', 10),
      dms: {
        [canonicalDmId('alice', 'carol')]: header('carol', 50),
        [canonicalDmId('alice', 'bob')]: header('bob', 20),
      },
    })
    const summaries = summarizeConversations(state, team)
    expect(summaries.map((summary) => summary.title)).toEqual(['general', 'CAROL', 'BOB', 'DAVE'])
    expect(summaries[1]).toMatchObject({
      id: canonicalDmId('alice', 'carol'),
      preview: 'from carol',
      lastMessageAt: 50,
      unread: 1,
    })
    expect(summaries[3]).toMatchObject({ preview: '', lastMessageAt: null, unread: 0 })
  })

  test('is empty while signed out', () => {
    expect(summarizeConversations(stateOf({ me: null }), [teammate('bob')])).toEqual([])
  })
})

describe('message feeds', () => {
  test('watch #general, the open conversation, and unread DMs only', () => {
    const unreadDm = canonicalDmId('alice', 'bob')
    const readDm = canonicalDmId('alice', 'carol')
    const state = stateOf({
      selectedId: canonicalDmId('alice', 'dave'),
      dms: { [unreadDm]: header('bob', 20), [readDm]: header('carol', 20) },
      cursors: { [readDm]: 20 },
    })
    expect([...wantedFeeds(state)].sort()).toEqual(
      [GENERAL, unreadDm, canonicalDmId('alice', 'dave')].sort(),
    )
    expect(wantedFeeds(stateOf({ me: null })).size).toBe(0)
  })

  test('announce only messages that arrive after the first snapshot', () => {
    const history = [message('a', 'bob', 1)]
    expect(freshMessages(undefined, history)).toEqual([])
    expect(freshMessages(history, [...history, message('b', 'carol', 2)])).toEqual([
      message('b', 'carol', 2),
    ])
  })
})

describe('conversation headers', () => {
  test('#general is a titled group without participants', () => {
    expect(headerFor(GENERAL, 'alice', 'hi')).toEqual({
      type: 'group',
      title: 'general',
      participantIds: [],
      lastMessageText: 'hi',
      lastMessageAt: SERVER_TIME,
      lastSenderId: 'alice',
    })
  })

  test('a DM derives its participants from the canonical ID and trims the preview', () => {
    const doc = headerFor(canonicalDmId('bob', 'alice'), 'bob', 'x'.repeat(500))
    expect(doc).toMatchObject({ type: 'dm', participantIds: ['alice', 'bob'], lastSenderId: 'bob' })
    expect(doc).not.toHaveProperty('title')
    expect(doc.lastMessageText).toHaveLength(140)
  })
})
