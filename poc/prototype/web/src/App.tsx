import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { getSenderId, requestPeerChat } from './peer-chat'
import type { PeerMessage } from './peer-chat'
import './style.css'

declare const __DIRECT_BOT_TYPE__: 'peer' | 'http-mock' | 't3'
declare const __LOCAL_AGENT_AVAILABLE__: boolean
declare const __GATHER_CLOUD__: boolean
declare const __DIRECT_BOT_USES_LOCAL_AGENT_API__: boolean

const hasPeerChat = __DIRECT_BOT_TYPE__ === 'peer'
const directTarget = __DIRECT_BOT_TYPE__ === 't3' ? 'teammate T3 agent' : 'teammate mock API'

const modes = [
  {
    id: 'direct',
    label: 'Direct',
    description: hasPeerChat
      ? 'Chat with someone on another device.'
      : `Send your message to the ${directTarget}.`,
  },
  {
    id: 'local-agent',
    label: 'Ask with My Agent',
    description: __LOCAL_AGENT_AVAILABLE__ ? 'Use your local T3 Desktop agent.' : 'Available in a local T3 preview.',
  },
] as const

type Mode = (typeof modes)[number]['id']

type Message = {
  id?: string
  sender: 'You' | 'Teammate' | 'Mock Teammate Bot' | 'Teammate T3 Agent' | 'My T3 Agent'
  text: string
}

type ChatResponse = {
  chatId?: string
  contextId?: string
  reply?: string
  error?: string
  message?: { contextId?: string; parts?: Array<{ text?: string }> }
}

type AgentStatus = { host: string; ready: boolean }

const App = () => {
  const [mode, setMode] = useState<Mode>('direct')
  const [draft, setDraft] = useState('')
  const [agentMessages, setAgentMessages] = useState<Message[]>([])
  const [peerMessages, setPeerMessages] = useState<PeerMessage[]>([])
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set())
  const [senderId] = useState(getSenderId)
  const [peerError, setPeerError] = useState('')
  const [chatId, setChatId] = useState<string>()
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [agentStatus, setAgentStatus] = useState<AgentStatus>()
  const transcript = useRef<HTMLDivElement>(null)
  const peerMode = mode === 'direct' && hasPeerChat
  const modeLocked = sending || (!peerMode && agentMessages.length > 0)
  const messages = useMemo<Message[]>(() => peerMode
    ? peerMessages.filter(({ id }) => !dismissed.has(id)).map(({ id, senderId: from, text }) => ({
        id, sender: senderId === from ? 'You' : 'Teammate', text,
      }))
    : agentMessages,
  [peerMode, peerMessages, dismissed, senderId, agentMessages])

  useEffect(() => {
    if (__DIRECT_BOT_TYPE__ !== 't3') return
    const controller = new AbortController()
    const refresh = () => fetch('./api/direct-bot/status', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]), cache: 'no-store' })
      .then((response) => response.ok ? response.json() : undefined)
      .then((status) => {
        if (!controller.signal.aborted && typeof status?.host === 'string' && typeof status.ready === 'boolean') {
          setAgentStatus({ host: status.host, ready: status.ready })
        }
      })
      .catch(() => { if (!controller.signal.aborted) setAgentStatus(undefined) })
    void refresh()
    const timer = __GATHER_CLOUD__ ? setInterval(refresh, 5000) : undefined
    return () => { controller.abort(); clearInterval(timer) }
  }, [])

  const directDescription = agentStatus?.ready
    ? `T3 agent on ${agentStatus.host}.`
    : agentStatus && `Waiting for bridge approval on ${agentStatus.host}.`

  useEffect(() => {
    if (!peerMode) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const latest = await requestPeerChat({ signal: controller.signal })
        if (controller.signal.aborted) return
        setPeerMessages((current) => current.at(-1)?.id === latest.at(-1)?.id ? current : latest)
        setPeerError('')
      } catch {
        if (!controller.signal.aborted) setPeerError('The chat server is unavailable. Retrying…')
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, 1000)
    }
    void poll()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [peerMode])

  useEffect(() => {
    const view = transcript.current
    if (view) view.scrollTop = view.scrollHeight
  }, [messages, sending, error])

  const newChat = () => {
    setAgentMessages([])
    setDismissed(new Set(peerMessages.map(({ id }) => id)))
    setDraft('')
    setChatId(undefined)
    setError('')
  }

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const message = draft.trim()
    if (!message || sending) return

    setError('')
    if (peerMode) {
      setSending(true)
      try {
        await requestPeerChat({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ senderId, text: message }),
        })
        setDraft('')
      } catch {
        setError('Could not send the message. Try again.')
      } finally {
        setSending(false)
      }
      return
    }

    setDraft('')
    setAgentMessages((current) => [...current, { sender: 'You', text: message }])
    const direct = mode === 'direct'
    const a2a = direct && !__DIRECT_BOT_USES_LOCAL_AGENT_API__
    const connectionError = direct
      ? `Cannot reach the ${directTarget}. Check its address and whether it is running.`
      : 'Open Gather through the local T3 preview to use your agent.'
    setSending(true)
    try {
      const response = await fetch(direct ? './api/direct-bot' : './api/local-agent', {
        method: 'POST',
        headers: a2a
          ? { 'Content-Type': 'application/a2a+json', 'A2A-Version': '1.0' }
          : { 'Content-Type': 'application/json' },
        body: JSON.stringify(a2a
          ? { message: { messageId: crypto.randomUUID(), contextId: chatId, role: 'ROLE_USER', parts: [{ text: message }] } }
          : { chatId, message }),
      })
      const result: ChatResponse = await response.json()
      const updatedChatId = a2a ? result.message?.contextId ?? result.contextId : result.chatId
      if (typeof updatedChatId === 'string') setChatId(updatedChatId)
      const reply = a2a ? result.message?.parts?.[0]?.text : result.reply
      if (!response.ok || typeof reply !== 'string' || !reply.trim()) {
        setError(typeof result.error === 'string'
          ? result.error
          : direct ? connectionError : 'The local T3 agent did not return a reply.')
        return
      }
      setAgentMessages((current) => [...current, {
        sender: direct
          ? __DIRECT_BOT_TYPE__ === 't3' ? 'Teammate T3 Agent' : 'Mock Teammate Bot'
          : 'My T3 Agent',
        text: reply,
      }])
    } catch {
      setError(connectionError)
    } finally {
      setSending(false)
    }
  }

  return (
    <main className="chat">
      <header className="heading">
        <h1>T3 Gather</h1>
        <div className="heading-actions">
          {!__GATHER_CLOUD__ && <a href="?game=starship">Starship</a>}
          <button type="button" className="secondary" onClick={newChat} disabled={sending}>
            New Chat
          </button>
        </div>
      </header>

      {__GATHER_CLOUD__ ? <p className="muted" role="status">{agentStatus?.ready
        ? directDescription : agentStatus?.host ? `Bridge unavailable on ${agentStatus.host}.` : 'Waiting for the agent PC to connect.'}</p> : <fieldset className="modes" disabled={modeLocked}>
        <legend>Chat mode</legend>
        <div className="mode-options">
          {modes.map(({ id, label, description }) => (
            <label className="mode" key={id}>
              <input
                type="radio"
                name="mode"
                value={id}
                checked={mode === id}
                disabled={id === 'local-agent' && !__LOCAL_AGENT_AVAILABLE__}
                onChange={() => {
                  setError('')
                  setMode(id)
                }}
              />
              <span><strong>{label}</strong><small>{id === 'direct' && directDescription ? directDescription : description}</small></span>
            </label>
          ))}
        </div>
      </fieldset>}

      <div className="transcript" role="log" aria-label="Conversation" ref={transcript}>
        {messages.length === 0 && <p className="muted">Send a message to start the chat.</p>}
        {messages.map(({ id, sender, text }, index) => (
          <article className={sender === 'You' ? 'message own' : 'message'} key={id ?? index}>
            <strong>{sender}</strong>
            <p>{text}</p>
          </article>
        ))}
        {sending && <p className="muted" role="status">
          {peerMode ? 'Sending…' : mode === 'direct' ? `Waiting for the ${directTarget}…` : 'Waiting for your T3 agent…'}
        </p>}
        {error && <p role="alert" className="error">{error}</p>}
        {peerMode && peerError && <p role="status" className="error">{peerError}</p>}
      </div>

      <form className="composer" onSubmit={send}>
        <input
          aria-label="Message"
          placeholder="Type a message"
          value={draft}
          maxLength={2000}
          readOnly={peerMode && sending}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" disabled={!draft.trim() || sending}>Send</button>
      </form>
    </main>
  )
}

export { App }
