import { SHARED_AGENT_CONFIG } from './constants.ts'

interface SharedMessage {
  readonly role: 'user' | 'agent'
  readonly text: string
  readonly host?: string
  readonly threadId?: string
}

interface SharedConversation {
  readonly id: string
  readonly messages: readonly SharedMessage[]
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const newConversation = (): SharedConversation => ({
  id: crypto.randomUUID(),
  messages: [],
})

const storageKeyFor = (meUid: string, ownerUid: string): string =>
  `${SHARED_AGENT_CONFIG.storagePrefix}${meUid}:${ownerUid}`

const isValidMessage = (value: unknown): value is SharedMessage => {
  if (typeof value !== 'object' || !value) return false
  const item = value as Record<string, unknown>
  return (
    (item.role === 'user' || item.role === 'agent') &&
    typeof item.text === 'string' &&
    (item.host === undefined || typeof item.host === 'string') &&
    (item.threadId === undefined || typeof item.threadId === 'string')
  )
}

const readConversation = (storage: StorageLike | undefined, key: string): SharedConversation => {
  try {
    const raw = storage?.getItem(key)
    if (!raw) return newConversation()
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || !parsed) return newConversation()
    const record = parsed as Record<string, unknown>
    if (typeof record.id !== 'string' || !record.id || !Array.isArray(record.messages)) {
      return newConversation()
    }
    const messages = record.messages.filter(isValidMessage).slice(-SHARED_AGENT_CONFIG.maxMessages)
    return { id: record.id, messages }
  } catch {
    return newConversation()
  }
}

const saveConversation = (
  storage: StorageLike | undefined,
  key: string,
  conversation: SharedConversation,
): void => {
  try {
    const trimmed: SharedConversation = {
      id: conversation.id,
      messages: conversation.messages.slice(-SHARED_AGENT_CONFIG.maxMessages),
    }
    storage?.setItem(key, JSON.stringify(trimmed))
  } catch {
    return
  }
}

export { newConversation, readConversation, saveConversation, storageKeyFor }
export type { SharedConversation, SharedMessage, StorageLike }
