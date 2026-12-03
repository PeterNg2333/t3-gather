import { useEffect, useRef, useState } from 'react'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase, onValue, ref } from 'firebase/database'
import { parseInvite } from './mailbox'
import { askBrowserFolderAgent, shareBrowserFolderAgent } from '../../../poc/folder-agent/browser'
import { newConversation, readConversation, saveConversation } from '../../../poc/folder-agent/conversation-storage'
import type { Conversation } from '../../../poc/folder-agent/conversation-storage'
import '../style.css'
import '../../../poc/folder-agent/ui.css'

const loopback = ['localhost', '127.0.0.1'].includes(location.hostname)
async function connect() {
  const env = import.meta.env
  const demo = loopback && env.VITE_GATHER_EMULATOR === '1'
  const config = demo ? {
    projectId: 'demo-t3-gather', apiKey: 'demo-key', authDomain: 'localhost', databaseURL: 'https://demo-t3-gather-default-rtdb.firebaseio.com',
  } : env.VITE_FIREBASE_PROJECT_ID ? {
    projectId: env.VITE_FIREBASE_PROJECT_ID, apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, databaseURL: env.VITE_FIREBASE_DATABASE_URL,
  } : await (await fetch('/__/firebase/init.json')).json()
  if (!config.projectId || !config.apiKey || !config.databaseURL) throw new Error('Configure the Firebase web app and RTDB URL first.')
  const app = initializeApp(config)
  const auth = getAuth(app)
  const db = getDatabase(app)
  if (demo) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectDatabaseEmulator(db, '127.0.0.1', 9000)
  }
  return { auth, db, projectId: config.projectId as string, inviteBase: demo ? location.origin : 'https://' + config.projectId + '.web.app' }
}

export function FirebaseApp() {
  const [client, setClient] = useState<Awaited<ReturnType<typeof connect>>>()
  const [user, setUser] = useState<User | null>(null)
  const [question, setQuestion] = useState('')
  const [invite, setInvite] = useState(location.hash)
  const [link, setLink] = useState('')
  const [hostStatus, setHostStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [conversation, setConversation] = useState<Conversation>()
  const [loadedKey, setLoadedKey] = useState('')
  const stop = useRef<(() => Promise<void>) | undefined>(undefined)
  const transcript = useRef<HTMLDivElement>(null)
  let owner = ''
  try { owner = parseInvite(invite.includes('#') ? invite.slice(invite.indexOf('#')) : invite).owner } catch { /* Wait for a complete invite. */ }
  const key = client && user && owner ? JSON.stringify(['gather-conversation-v1', client.projectId, user.uid, owner]) : ''
  const end = async () => { const close = stop.current; stop.current = undefined; setLink(''); setHostStatus(''); await close?.() }
  useEffect(() => {
    let off = () => {}
    setLink(''); setHostStatus('')
    void connect().then(c => {
      setClient(c)
      off = onAuthStateChanged(c.auth, u => setUser(u))
    }).catch(() => setError('Firebase configuration is missing. Check the local settings or Firebase Hosting.'))
    return () => { off(); const close = stop.current; stop.current = undefined; void close?.().catch(() => {}) }
  }, [])
  useEffect(() => {
    setLoadedKey(key)
    if (!key) { setConversation(undefined); return }
    const saved = readConversation(localStorage, key)
    saveConversation(localStorage, key, saved)
    setConversation(saved)
  }, [key])
  useEffect(() => { transcript.current?.scrollTo({ top: transcript.current.scrollHeight }) }, [conversation?.messages.length, busy])
  useEffect(() => {
    if (!client || !link) return
    const disconnected = onValue(ref(client.db, '.info/connected'), s => {
      if (!s.val()) { void end().catch(() => {}); setError('Connection lost. Start sharing again after reconnecting.') }
    })
    const target = parseInvite(link.slice(link.indexOf('#')))
    const missing = onValue(ref(client.db, 'gatherHosts/' + target.owner + '/' + target.session), s => {
      if (!s.exists() && stop.current) { void end().catch(() => {}); setError('Sharing ended. Start sharing again to get a new invite.') }
    })
    return () => { disconnected(); missing() }
  }, [client, link])
  useEffect(() => { const change = () => setInvite(location.hash); window.addEventListener('hashchange', change); return () => window.removeEventListener('hashchange', change) }, [])

  function update(value: Conversation) {
    saveConversation(localStorage, key, value)
    setConversation(value)
  }
  async function run(action: () => Promise<void>) {
    setBusy(true); setError('')
    try { await action() } catch (e) { setError(e instanceof Error ? e.message : 'Request failed.') }
    finally { setBusy(false) }
  }
  async function startHost() {
    if (!client || !user) return
    const session = await shareBrowserFolderAgent(client.db, user, setError, setHostStatus)
    stop.current = session.stop
    const value = client.inviteBase + '/#' + new URLSearchParams(session.invite).toString()
    setLink(value)
    setInvite(value)
    setHostStatus('Sharing this PC’s agent. Keep this page open.')
  }
  async function sendQuestion() {
    if (!client || !user || !conversation || loadedKey !== key) return
    const target = parseInvite(invite.includes('#') ? invite.slice(invite.indexOf('#')) : invite)
    const text = question.trim()
    if (!text) return
    const next: Conversation = { ...conversation, messages: [...conversation.messages, { role: 'user', text }] }
    update(next)
    const reply = await askBrowserFolderAgent(client.db, user.uid, target, conversation.id, text)
    if (client.auth.currentUser?.uid !== user.uid) return
    update({ ...next, messages: [...next.messages, { role: 'agent', text: reply.text, host: reply.host, threadId: reply.threadId }] })
    setQuestion('')
  }
  return <main className="chat"><header className="heading"><h1>T3 Gather</h1>
    <div className="heading-actions"><a href="?game=starship" target="_blank" rel="noreferrer">Starship</a>
      {user && <button disabled={busy} onClick={() => void run(async () => { await end(); await signOut(client!.auth) })}>Sign out</button>}</div>
  </header>
    {!user ? <p><button disabled={!client || busy} onClick={() => void run(async () => {
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      await signInWithPopup(client!.auth, provider)
    })}>Sign in with Google</button></p> : <>
      <p>Signed in as {user.email}. <small className="muted">Member UID: {user.uid}</small></p>
      {loopback && <section><button disabled={busy} onClick={() => void run(link ? end : startHost)}>{link ? 'Stop sharing' : 'Share this PC’s agent'}</button>
        {link && <p><label>Invite link <input aria-label="Invite link" readOnly value={link} onFocus={e => e.target.select()} style={{ width: '100%' }} /></label></p>}
        {hostStatus && <p role="status">{hostStatus}</p>}</section>}
      <p><label>Agent invite <input aria-label="Agent invite" required disabled={busy} value={invite} onChange={e => setInvite(e.target.value)} style={{ width: '100%' }} /></label></p>
      {conversation && loadedKey === key && <>
        <div className="conversation-heading"><small className="muted">Conversation <span data-testid="conversation-id">{conversation.id}</span></small>
          <button className="secondary" disabled={busy} onClick={() => { update(newConversation()); setQuestion(''); setError('') }}>New conversation</button></div>
        <div ref={transcript} className="transcript" role="log" aria-label="Conversation">
          {!conversation.messages.length && <p className="muted">Ask a question. Follow-ups stay in this conversation.</p>}
          {conversation.messages.map((message, index) => <article key={index} className={'message' + (message.role === 'user' ? ' own' : '')} data-thread-id={message.threadId}>
            <strong>{message.role === 'user' ? 'You' : message.host ?? 'Agent'}</strong><p>{message.text}</p></article>)}
        </div>
      </>}
      <form onSubmit={e => { e.preventDefault(); void run(sendQuestion) }}>
        <div className="composer"><input aria-label="Question" placeholder="Ask a question" required disabled={busy} maxLength={1800} value={question} onChange={e => setQuestion(e.target.value)} />
          <button disabled={busy || !question.trim() || !key || loadedKey !== key}>Send</button></div>
      </form>
    </>}
    {busy && <p role="status">Waiting for a response…</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </main>
}
