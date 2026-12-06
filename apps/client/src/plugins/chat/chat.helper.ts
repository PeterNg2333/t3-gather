import { SERVER_TIME, type ConversationDoc, type Teammate, type WriteDoc } from '@/kernel/sdk.ts'
import { canonicalDmId } from '@/shared/helpers/index.ts'
import { CHAT_CONFIG } from './constants.ts'
import type { ChatMessage, ChatState, ConversationSummary } from './types.ts'

const headerOf = (state: ChatState, conversationId: string): ConversationDoc | undefined =>
  conversationId === CHAT_CONFIG.generalId
    ? (state.general ?? undefined)
    : state.dms[conversationId]

const isUnread = (state: ChatState, conversationId: string): boolean => {
  const header = headerOf(state, conversationId)
  if (!header || header.lastSenderId === state.me) {
    return false
  }
  return (header.lastMessageAt ?? 0) > (state.cursors[conversationId] ?? 0)
}

const unreadCount = (state: ChatState, conversationId: string): number => {
  if (!isUnread(state, conversationId)) {
    return 0
  }
  const cursor = state.cursors[conversationId] ?? 0
  const unseen = (state.feeds[conversationId] ?? []).filter(
    (message) => message.senderId !== state.me && message.createdAt > cursor,
  )
  return Math.max(1, unseen.length)
}

const totalUnread = (state: ChatState): number =>
  [CHAT_CONFIG.generalId, ...Object.keys(state.dms)].reduce(
    (total, conversationId) => total + unreadCount(state, conversationId),
    0,
  )

const wantedFeeds = (state: ChatState): ReadonlySet<string> =>
  new Set(
    state.me === null
      ? []
      : [
          CHAT_CONFIG.generalId,
          ...(state.selectedId ? [state.selectedId] : []),
          ...Object.keys(state.dms).filter((conversationId) => isUnread(state, conversationId)),
        ],
  )

const summarizeConversations = (
  state: ChatState,
  team: readonly Teammate[],
): ConversationSummary[] => {
  const me = state.me
  if (me === null) {
    return []
  }
  const summaryOf = (id: string, title: string, peer: Teammate | null): ConversationSummary => {
    const header = headerOf(state, id)
    return {
      id,
      title,
      peer,
      preview: header?.lastMessageText ?? '',
      lastMessageAt: header?.lastMessageAt ?? null,
      unread: unreadCount(state, id),
    }
  }
  const dms = team
    .filter((mate) => mate.uid !== me)
    .map((mate) => summaryOf(canonicalDmId(me, mate.uid), mate.displayName, mate))
    .toSorted((first, second) => (second.lastMessageAt ?? 0) - (first.lastMessageAt ?? 0))
  return [summaryOf(CHAT_CONFIG.generalId, CHAT_CONFIG.generalTitle, null), ...dms]
}

const freshMessages = (
  previous: readonly ChatMessage[] | undefined,
  next: readonly ChatMessage[],
): ChatMessage[] => {
  if (!previous) {
    return []
  }
  const seen = new Set(previous.map((message) => message.id))
  return next.filter((message) => !seen.has(message.id))
}

const headerFor = (
  conversationId: string,
  senderId: string,
  body: string,
): WriteDoc<'conversations'> => {
  const isGeneral = conversationId === CHAT_CONFIG.generalId
  return {
    type: isGeneral ? 'group' : 'dm',
    ...(isGeneral ? { title: CHAT_CONFIG.generalTitle } : {}),
    participantIds: isGeneral ? [] : conversationId.split('_').slice(1),
    lastMessageText: body.slice(0, CHAT_CONFIG.previewMaxLength),
    lastMessageAt: SERVER_TIME,
    lastSenderId: senderId,
  }
}

export {
  freshMessages,
  headerFor,
  headerOf,
  isUnread,
  summarizeConversations,
  totalUnread,
  unreadCount,
  wantedFeeds,
}
