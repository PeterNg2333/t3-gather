import { useEffect, useState } from 'react'
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { goOffline, goOnline, onValue, ref } from 'firebase/database'
import { connect } from './client'
import type { GatherClient } from './client'
import { Gather } from '../gather/Gather'
import '../style.css'
import '../gather/gather.css'

export function FirebaseApp() {
  const [client, setClient] = useState<GatherClient>()
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [member, setMember] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    let off = () => {}
    void connect().then(value => {
      if (!active) return
      setClient(value)
      off = onAuthStateChanged(value.auth, account => {
        if (account) goOnline(value.db)
        else goOffline(value.db)
        setMember(false); setUser(account); setReady(true)
      })
    }).catch(failure => { if (active) { setReady(true); setError(failure.message) } })
    return () => { active = false; off() }
  }, [])
  useEffect(() => {
    if (!client || !user) return
    setChecking(true); setError('')
    return onValue(ref(client.db, 'gatherMembers/' + user.uid), snapshot => {
      setMember(snapshot.val() === true); setChecking(false)
    }, failure => { setError(failure.message); setChecking(false) })
  }, [client, user])

  if (client && user && member) return <Gather key={user.uid} client={client} user={user} />
  return <main className="gather-signin"><div className="gather-wordmark"><span>g</span> t3 gather</div>
    <h1>A place for the team.</h1><p>Catch up with a teammate, tend your garden, or ask a shared agent.</p>
    {!ready || checking ? <p role="status">Connecting to Gather…</p> : user ? <>
      <p>Your account needs a team invitation. Ask your Gather administrator to enable your member UID.</p>
      <code>{user.uid}</code><p><button className="secondary" onClick={() => void signOut(client!.auth)}>Sign out</button></p>
    </> : <button disabled={!client} onClick={() => {
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      void signInWithPopup(client!.auth, provider).catch(failure => setError(failure.message))
    }}>Sign in with Google</button>}
    {error && <p role="alert" className="error">{error}</p>}
  </main>
}
