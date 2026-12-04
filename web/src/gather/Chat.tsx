import { useEffect, useRef, useState } from 'react'
import type { Player, Teammate } from '../core/games'
import type { GatherClient } from '../firebase/client'
import { openChat, sendChat, watchChat } from '../firebase/team'
import type { ChatMessage } from '../firebase/team'

export function Chat({ client, player, peer }: { client: GatherClient; player: Player; peer: Teammate }) {
  const [chatId, setChatId] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const transcript = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let active = true
    let off = () => {}
    void openChat(client.db, player.uid, peer.uid).then(id => {
      if (!active) return
      setChatId(id)
      off = watchChat(client.db, id, setMessages, failure => setError(failure.message))
    }).catch(failure => { if (active) setError(failure.message) })
    return () => { active = false; off() }
  }, [client, player.uid, peer.uid])
  useEffect(() => { transcript.current?.scrollTo({ top: transcript.current.scrollHeight }) }, [messages])
  return <section className="gather-direct-chat">
    <h2>{peer.name}</h2><p className="gather-subtitle">{peer.online ? peer.activity : 'Offline. They can read your message when they return.'}</p>
    <div className="transcript" ref={transcript} role="log" aria-label={`Chat with ${peer.name}`}>
      {!messages.length && <p className="muted">Say hello to {peer.name}.</p>}
      {messages.map(message => <article className={'message' + (message.from === player.uid ? ' own' : '')} key={message.id}>
        <strong>{message.from === player.uid ? 'You' : peer.name}</strong><p>{message.text}</p>
      </article>)}
    </div>
    <form className="composer" onSubmit={event => {
      event.preventDefault(); setBusy(true); setError('')
      void sendChat(client.db, chatId, player.uid, draft).then(() => setDraft(''))
        .catch(failure => setError(failure.message)).finally(() => setBusy(false))
    }}><input aria-label="Message" placeholder={`Message ${peer.name}`} maxLength={1200} value={draft} onChange={event => setDraft(event.target.value)} />
      <button disabled={busy || !chatId || !draft.trim()}>Send</button></form>
    {error && <p className="error" role="alert">{error}</p>}
  </section>
}
