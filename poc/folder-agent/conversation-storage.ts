export type ChatMessage = { role: 'user' | 'agent'; text: string; threadId?: string; host?: string }
export type Conversation = { id: string; messages: ChatMessage[] }
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
export function newConversation(): Conversation { return { id: crypto.randomUUID(), messages: [] } }
export function readConversation(storage: StorageLike, key: string): Conversation {
  try {
    const data = JSON.parse(storage.getItem(key) ?? 'null')
    if (typeof data?.id === 'string' && /^[a-zA-Z0-9:_-]{1,128}$/.test(data.id) && Array.isArray(data.messages) &&
        data.messages.length <= 40 && data.messages.every((m: ChatMessage) => ['user', 'agent'].includes(m.role) && typeof m.text === 'string' && m.text.length <= 20000)) return data
  } catch { /* A missing or invalid local record starts a new conversation. */ }
  return newConversation()
}
export function saveConversation(storage: StorageLike, key: string, value: Conversation) {
  storage.setItem(key, JSON.stringify({ id: value.id, messages: value.messages.slice(-40) }))
}
