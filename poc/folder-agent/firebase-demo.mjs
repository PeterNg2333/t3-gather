import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase } from 'firebase/database'
import { shareFolderAgent, askFolderAgent } from './firebase.mjs'

// Emulator-only identities. No production Firebase project is used.
const projectId = 'demo-t3-gather'
const namespace = projectId + '-default-rtdb'
const receiver = process.argv[2] === 'receiver'
const account = process.argv[3] ?? randomUUID()
const email = (receiver ? 'receiver-' : 'sender-') + account + '@example.test'
const app = initializeApp({ projectId, apiKey: 'demo-key', databaseURL: 'https://' + namespace + '.firebaseio.com' })
const auth = getAuth(app)
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
const db = getDatabase(app)
connectDatabaseEmulator(db, '127.0.0.1', 9000)
const { user } = await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true })))
assert.ok((await fetch('http://127.0.0.1:9000/gatherMembers/' + user.uid + '.json?ns=' + namespace,
  { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: 'true' })).ok)
let session
let host
const deadline = setTimeout(() => { host?.kill(); process.exit(1) }, 260000)
try {
  if (receiver) {
    session = await shareFolderAgent(db, user.uid)
    process.send({ invite: session.invite, pid: process.pid })
    await new Promise(resolve => process.once('message', resolve))
  } else {
    async function startReceiver() {
      host = fork(new URL(import.meta.url), ['receiver', account], { execArgv: ['--experimental-strip-types'], stdio: ['ignore', 'inherit', 'inherit', 'ipc'] })
      return new Promise((resolve, reject) => {
        host.once('message', resolve)
        host.once('error', reject)
        host.once('exit', code => reject(new Error('Receiver exited before invitation: ' + code)))
      })
    }
    async function stopReceiver() {
      const stopped = new Promise(resolve => host.once('exit', resolve))
      host.send('stop')
      assert.equal(await stopped, 0)
      host = undefined
    }
    const conversationId = randomUUID()
    const label = 'FIREBASE-' + randomUUID().slice(0, 8)
    const firstHost = await startReceiver()
    assert.notEqual(firstHost.pid, process.pid)
    const first = await askFolderAgent(db, user.uid, firstHost.invite, conversationId,
      'Remember the label ' + label + '. What is the support code? Give the code and label.')
    assert.match(first.text, /MAPLE-742/)
    assert.ok(first.text.includes(label))
    await stopReceiver()
    const secondHost = await startReceiver()
    assert.notEqual(firstHost.pid, secondHost.pid)
    assert.equal(firstHost.invite.owner, secondHost.invite.owner)
    assert.notEqual(firstHost.invite.session, secondHost.invite.session)
    const second = await askFolderAgent(db, user.uid, secondHost.invite, conversationId,
      'What label did I ask you to remember, and who owns the open P1 Wi-Fi ticket at Maple? Give the label, ticket ID and assignee.')
    assert.ok(second.text.includes(label))
    assert.match(second.text, /T-104/)
    assert.match(second.text, /Iris/)
    assert.equal(second.threadId, first.threadId)
    assert.equal(first.scopeEnforcement, 'os-read-only')
    assert.equal(second.scopeEnforcement, 'os-read-only')
    await stopReceiver()
    const result = { executedAt: new Date().toISOString(), route: 'Firebase Auth + encrypted RTDB mailbox -> native T3 Codex -> RTDB (emulators)',
      conversationId, receiverRestart: true, callerUidFromAuthenticatedMailbox: true, sameThread: true,
      first: { text: first.text, threadId: first.threadId, link: first.link }, second: { text: second.text, threadId: second.threadId, link: second.link } }
    await mkdir(new URL('./demo/codex/', import.meta.url), { recursive: true })
    await writeFile(new URL('./demo/codex/firebase-results.json', import.meta.url), JSON.stringify(result, null, 2) + '\n')
    console.log(JSON.stringify(result, null, 2))
    console.log('PASS: Firebase mailbox, receiver process restart, same conversationId, same isolated native Codex thread and retained memory.')
  }
} finally {
  clearTimeout(deadline)
  host?.kill()
  await session?.stop()
  await deleteApp(app)
}
process.exit(0)
