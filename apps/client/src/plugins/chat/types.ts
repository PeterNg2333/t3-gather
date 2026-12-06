import type { ConversationDoc, DataPort, Readable, Teammate, Uid, User } from '@/kernel/sdk.ts'

interface ChatAccount {
  me: User
  data: DataPort
}

interface ChatMessage {
  id: string
  senderId: Uid
  body: string
  createdAt: number
}

interface ChatState {
  me: Uid | null
  general: ConversationDoc | null
  dms: Readonly<Record<string, ConversationDoc>>
  cursors: Readonly<Record<string, number>>
  feeds: Readonly<Record<string, readonly ChatMessage[]>>
  selectedId: string | null
  visible: boolean
}

interface ConversationSummary {
  id: string
  title: string
  peer: Teammate | null
  preview: string
  lastMessageAt: number | null
  unread: number
}

interface ChatService extends Readable<ChatState> {
  select(conversationId: string | null): void
  openDm(uid: Uid): void
  setVisible(visible: boolean): void
  send(conversationId: string, text: string): Promise<void>
  dispose(): void
}

export type { ChatAccount, ChatMessage, ChatService, ChatState, ConversationSummary }
