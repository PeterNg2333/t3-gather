import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase, get, ref } from 'firebase/database'
import { ask, share } from '../web/src/firebase/mailbox.ts'

// Use only local emulators. The owner credential below is an emulator-only convention.
const projectId = 'demo-t3-gather'
const namespace = projectId + '-default-rtdb'
const run = randomUUID()
const apps = []
const admin = async (path, method, value) => {
  const res = await fetch('http://127.0.0.1:9000/' + path + '.json?ns=' + namespace, {
    method, headers: { Authorization: 'Bearer owner' }, body: value === undefined ? undefined : JSON.stringify(value),
  })
  assert.ok(res.ok, await res.text())
}
async function user(name, member) {
  const app = initializeApp({ projectId, apiKey: 'demo-key', databaseURL: 'https://' + namespace + '.firebaseio.com' }, name)
  apps.push(app)
  const auth = getAuth(app)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const email = name + run + '@example.test'
  const credential = GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true }))
  const { user } = await signInWithCredential(auth, credential)
  const db = getDatabase(app)
  connectDatabaseEmulator(db, '127.0.0.1', 9000)
  if (member) await admin('gatherMembers/' + user.uid, 'PUT', true)
  return { db, uid: user.uid, token: await user.getIdToken() }
}

let session
try {
  const host = await user('host', true)
  const sender = await user('sender', true)
  const other = await user('other', true)
  const outsider = await user('outsider', false)
  const question = 'Check ' + run + ': what is 17 + 26?'
  let received
  session = await share(host.db, host.uid, 'emulated-agent-PC', async (prompt, id) => {
    assert.equal(prompt, question)
    const path = 'gatherInbox/' + host.uid + '/' + session.invite.session + '/' + id
    const record = (await get(ref(host.db, path))).val()
    assert.ok(record.ct && !JSON.stringify(record).includes(question))
    await assert.rejects(get(ref(other.db, path)))
    const forged = await fetch('http://127.0.0.1:9000/' + path + '/reply.json?ns=' + namespace + '&auth=' + sender.token, {
      method: 'PUT', body: JSON.stringify({ iv: record.iv, ct: record.ct }),
    })
    assert.equal(forged.status, 401)
    received = id
    return '43 ' + run
  }, e => console.error(e))
  const hostPath = 'gatherHosts/' + host.uid + '/' + session.invite.session
  await assert.rejects(get(ref(outsider.db, hostPath)))
  const result = await ask(sender.db, sender.uid, session.invite, question)
  assert.deepEqual(result, { host: 'emulated-agent-PC', id: received, text: '43 ' + run })
  assert.equal((await get(ref(host.db, 'gatherInbox/' + host.uid + '/' + session.invite.session))).exists(), false)
  await session.stop()
  session = undefined
  assert.equal((await get(ref(host.db, hostPath))).exists(), false)
  console.log('PASS: encrypted round trip, request ID, membership, mailbox isolation, response ownership and cleanup.')
} finally {
  await session?.stop()
  await Promise.all(apps.map(deleteApp))
}
// The Node Auth SDK can retain a refresh timer after the test apps are closed.
process.exit(0)
