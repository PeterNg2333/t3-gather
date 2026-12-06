import { createStore } from 'zustand/vanilla'
import { SERVER_TIME, type Dispose, type KernelEvents, type Readable } from '@/kernel/sdk.ts'
import { canonicalDmId } from '@/shared/helpers/index.ts'
import { freshMessages, headerFor, headerOf, isUnread, wantedFeeds } from './chat.helper.ts'
import { CHAT_CONFIG } from './constants.ts'
import type { ChatAccount, ChatService, ChatState } from './types.ts'

interface ChatServiceOptions {
  account: Readable<ChatAccount | null>
  onSaid(said: KernelEvents['chat:said']): void
  onError(error: Error): void
}

const EMPTY_STATE: ChatState = {
  me: null,
  general: null,
  dms: {},
  cursors: {},
  feeds: {},
  selectedId: null,
  visible: false,
}

const createChatService = ({ account, onSaid, onError }: ChatServiceOptions): ChatService => {
  const store = createStore<ChatState>()(() => EMPTY_STATE)
  const feeds = new Map<string, Dispose>()
  const markedRead = new Map<string, number>()
  const listeners: Dispose[] = []
  let current: ChatAccount | null = null

  const syncFeeds = (state: ChatState) => {
    const session = current
    const wanted = session ? wantedFeeds(state) : new Set<string>()
    for (const [conversationId, stop] of feeds) {
      if (!wanted.has(conversationId)) {
        stop()
        feeds.delete(conversationId)
      }
    }
    for (const conversationId of wanted) {
      if (session && !feeds.has(conversationId)) {
        feeds.set(
          conversationId,
          session.data.watchQuery(
            {
              collection: 'messages',
              parentId: conversationId,
              orderBy: { field: 'createdAt', direction: 'desc' },
              limit: CHAT_CONFIG.feedLimit,
            },
            (docs) => {
              const messages = docs
                .map(({ id, data }) => ({ id, ...data }))
                .toSorted((first, second) => first.createdAt - second.createdAt)
              const previous = store.getState().feeds[conversationId]
              store.setState((latest) => ({
                feeds: { ...latest.feeds, [conversationId]: messages },
              }))
              if (conversationId === CHAT_CONFIG.generalId) {
                freshMessages(previous, messages).forEach((message) =>
                  onSaid({ uid: message.senderId, text: message.body, at: message.createdAt }),
                )
              }
            },
            onError,
          ),
        )
      }
    }
  }

  const markRead = (state: ChatState) => {
    const session = current
    const conversationId = state.selectedId
    if (!session || !conversationId || !state.visible || !isUnread(state, conversationId)) {
      return
    }
    const lastMessageAt = headerOf(state, conversationId)?.lastMessageAt ?? 0
    if (markedRead.get(conversationId) === lastMessageAt) {
      return
    }
    markedRead.set(conversationId, lastMessageAt)
    session.data
      .merge(
        { collection: 'userState', id: session.me.uid },
        { readCursors: { [conversationId]: lastMessageAt } },
      )
      .catch(onError)
  }

  const follow = (next: ChatAccount | null) => {
    if (next === current) {
      return
    }
    if (next && next.me.uid === current?.me.uid && next.data === current.data) {
      current = next
      return
    }
    listeners.splice(0).forEach((stop) => stop())
    feeds.forEach((stop) => stop())
    feeds.clear()
    markedRead.clear()
    current = next
    if (next) {
      const { data, me } = next
      listeners.push(
        data.watchDoc(
          { collection: 'conversations', id: CHAT_CONFIG.generalId },
          (general) => store.setState({ general }),
          onError,
        ),
        data.watchQuery(
          {
            collection: 'conversations',
            where: [{ field: 'participantIds', op: 'array-contains', value: me.uid }],
          },
          (docs) =>
            store.setState({ dms: Object.fromEntries(docs.map((doc) => [doc.id, doc.data])) }),
          onError,
        ),
        data.watchDoc(
          { collection: 'userState', id: me.uid },
          (userState) => store.setState({ cursors: userState?.readCursors ?? {} }),
          onError,
        ),
      )
    }
    store.setState({ ...EMPTY_STATE, me: next?.me.uid ?? null, visible: store.getState().visible })
  }

  const stops = [store.subscribe(syncFeeds), store.subscribe(markRead), account.subscribe(follow)]
  follow(account.get())

  return {
    get: store.getState,
    subscribe: (listener) => store.subscribe((state) => listener(state)),
    select: (conversationId) => store.setState({ selectedId: conversationId }),
    openDm: (uid) => {
      const me = current?.me.uid
      if (me && me !== uid) {
        store.setState({ selectedId: canonicalDmId(me, uid) })
      }
    },
    setVisible: (visible) => {
      if (store.getState().visible !== visible) {
        store.setState({ visible })
      }
    },
    send: async (conversationId, text) => {
      const session = current
      const body = text.trim()
      if (!session || !body) {
        return
      }
      if (body.length > CHAT_CONFIG.messageMaxLength) {
        throw new Error(`Messages are limited to ${CHAT_CONFIG.messageMaxLength} characters`)
      }
      const senderId = session.me.uid
      const messageId = session.data.newId()
      await session.data.batch((writer) => {
        writer.set(
          { collection: 'conversations', id: conversationId },
          headerFor(conversationId, senderId, body),
        )
        writer.set(
          { collection: 'messages', parentId: conversationId, id: messageId },
          { senderId, body, createdAt: SERVER_TIME },
        )
        writer.merge(
          { collection: 'userState', id: senderId },
          { readCursors: { [conversationId]: SERVER_TIME } },
        )
      })
    },
    dispose: () => {
      stops.forEach((stop) => stop())
      follow(null)
    },
  }
}

export { createChatService }
export type { ChatServiceOptions }
