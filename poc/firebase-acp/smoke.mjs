import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase, get, ref } from 'firebase/database'
import { ask, share } from '../../web/src/firebase/mailbox.ts'
import { askAgent } from './ask-agent.mjs'
import { askT3 } from './ask-t3.mjs'

// This entry point always uses local demo emulators, including its simulated Google accounts.
const projectId = 'demo-t3-gather'
const namespace = projectId + '-default-rtdb'
const isHost = process.argv[2] === 'host'
const role = isHost ? 'receiver' : 'sender'
const localT3 = Boolean(process.env.GATHER_T3_THREAD_ID)
const hash = text => createHash('sha256').update(text).digest('hex')
const app = initializeApp({ projectId, apiKey: 'demo-key', databaseURL: 'https://' + namespace + '.firebaseio.com' })
const auth = getAuth(app)
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
const db = getDatabase(app)
connectDatabaseEmulator(db, '127.0.0.1', 9000)
let session
let hostProcess
const deadline = setTimeout(() => { console.error('PoC timed out.'); hostProcess?.kill(); process.exit(1) }, 280000)

try {
  const email = role + '-' + randomUUID() + '@example.test'
  const { user } = await signInWithCredential(auth, GoogleAuthProvider.credential(
    JSON.stringify({ sub: email, email, email_verified: true }),
  ))
  const member = await fetch('http://127.0.0.1:9000/gatherMembers/' + user.uid + '.json?ns=' + namespace, {
    method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: 'true',
  })
  assert.ok(member.ok, 'Emulator membership setup failed.')

  if (isHost) {
    session = await share(db, user.uid, hostname() + ' (local receiver)', async (question, id) => {
      console.log('Receiver received', id, 'through Firebase.')
      const reply = await (localT3 ? askT3(question, id) : askAgent(question))
      console.log('Receiver agent', reply.provider, 'answered from process', reply.pid)
      process.send({ type: 'answered', id, provider: reply.provider, pid: reply.pid, hash: hash(reply.text), threadId: reply.threadId })
      return reply.text
    }, message => { console.error(message); process.exitCode = 1 })
    // Only the invitation and diagnostic receipts use IPC. Questions and replies travel via RTDB.
    process.send({ type: 'invite', invite: session.invite, pid: process.pid })
    await new Promise(resolve => process.once('message', resolve))
  } else {
    hostProcess = fork(new URL(import.meta.url), ['host'], {
      execArgv: ['--experimental-strip-types'], stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    })
    const receipts = new Map()
    const invitation = await new Promise((resolve, reject) => {
      hostProcess.on('error', reject)
      hostProcess.once('exit', code => reject(new Error('Receiver exited early with code ' + code)))
      hostProcess.on('message', message => {
        if (message.type === 'invite') resolve(message)
        if (message.type === 'answered') receipts.set(message.id, message)
      })
    })
    assert.notEqual(invitation.pid, process.pid)
    for (const [question, answer] of [
      ['What is 17 plus 26? Reply with just the number.', '43'],
      ['What is 8 times 7? Reply with just the number.', '56'],
    ]) {
      console.log('Sender asks:', question)
      const reply = await ask(db, user.uid, invitation.invite, question)
      assert.match(reply.text, new RegExp('\\b' + answer + '\\b'))
      const receipt = receipts.get(reply.id)
      assert.ok(receipt, 'Missing matching agent receipt.')
      assert.equal(receipt.hash, hash(reply.text))
      assert.equal(receipt.provider, localT3 ? 'local-t3' : 'gather-text')
      if (localT3) assert.equal(receipt.threadId, process.env.GATHER_T3_THREAD_ID)
      assert.notEqual(receipt.pid, process.pid)
      console.log('Sender received:', JSON.stringify(reply))
    }
    const inbox = 'gatherInbox/' + invitation.invite.owner + '/' + invitation.invite.session
    const response = await fetch('http://127.0.0.1:9000/' + inbox + '.json?ns=' + namespace, {
      headers: { Authorization: 'Bearer owner' },
    })
    assert.equal(await response.json(), null, 'Mailbox should be empty after answers are read.')
    const stopped = new Promise(resolve => hostProcess.once('exit', resolve))
    hostProcess.send({ type: 'stop' })
    assert.equal(await stopped, 0)
    assert.equal((await get(ref(db, 'gatherHosts/' + invitation.invite.owner + '/' + invitation.invite.session))).exists(), false)
    console.log('PASS: Firebase → ' + (localT3 ? 'existing local T3 conversation' : 'ACP agent') + ' → Firebase, two questions and matching request IDs.')
  }
} finally {
  clearTimeout(deadline)
  hostProcess?.kill()
  await session?.stop()
  await deleteApp(app)
}
// Firebase Auth can retain refresh timers in a standalone Node test process.
process.exit(process.exitCode ?? 0)
