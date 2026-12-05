export type PeerMessage = { id: string; senderId: string; text: string }

const getSenderId = () => {
  const key = 'gather.peer-id'
  const fresh = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
  try {
    const saved = sessionStorage.getItem(key)
    if (saved && /^[a-f0-9]{32}$/.test(saved)) return saved
    sessionStorage.setItem(key, fresh)
  } catch {
    // The page can still chat when browser storage is unavailable.
  }
  return fresh
}

const room = new URLSearchParams(window.location.search).get('room') ?? 'main'
const peerChatUrl = `./api/peer-chat?room=${encodeURIComponent(room)}`

const requestPeerChat = async (options?: RequestInit): Promise<PeerMessage[]> => {
  const timeout = AbortSignal.timeout(8000)
  const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout
  const response = await fetch(peerChatUrl, { ...options, signal })
  const data: { messages?: PeerMessage[]; error?: string } = await response.json()
  if (!response.ok || !Array.isArray(data.messages)) throw new Error(data.error ?? 'Chat server unavailable.')
  return data.messages
}

export { getSenderId, requestPeerChat }
