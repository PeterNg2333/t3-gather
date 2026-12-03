import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { firebaseBridge } from './vite-plugin.mjs'
import { readConversation, saveConversation, newConversation } from './conversation-storage.ts'

test('browser conversation survives refresh and a new invite, while New conversation changes its ID', () => {
  const values = new Map()
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) }
  const key = JSON.stringify(['project', 'caller', 'agent-owner'])
  const first = readConversation(storage, key)
  first.messages.push({ role: 'user', text: 'Remember MAPLE.' })
  saveConversation(storage, key, first)
  assert.deepEqual(readConversation(storage, key), first)
  assert.notEqual(readConversation(storage, 'another-user').id, first.id)
  const next = newConversation()
  saveConversation(storage, key, next)
  assert.notEqual(readConversation(storage, key).id, first.id)
  assert.deepEqual(readConversation(storage, key).messages, [])
})

test('local UI endpoint verifies the owner and uses authenticated RTDB caller metadata', async t => {
  let handler
  let verifiedUid = 'owner'
  let created = Date.now()
  const dispatched = []
  const plugin = firebaseBridge({
    readInstallation: async () => ({ folder: 'C:/shared', providerId: 'gather-codex-isolated' }),
    verifyInstallation: async () => {},
    createConversations: () => Object.assign(async input => { dispatched.push(input); return { text: 'Answer', threadId: 'thread' } }, { close() {} }),
    fetch: async url => String(url).includes('accounts:lookup')
      ? Response.json({ users: [{ localId: verifiedUid, emailVerified: true, providerUserInfo: [{ providerId: 'google.com' }] }] })
      : Response.json({ caller: 'real-caller', ct: 'encrypted', pub: 'public', created }),
  })
  const server = createServer((req, res) => handler(req, res, () => { res.writeHead(404); res.end() }))
  plugin.configureServer({ config: { env: { VITE_FIREBASE_PROJECT_ID: 'test', VITE_FIREBASE_API_KEY: 'public', VITE_FIREBASE_DATABASE_URL: 'https://test.example' } },
    middlewares: { use: value => { handler = value } }, httpServer: server })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve) }))
  const base = 'http://127.0.0.1:' + server.address().port
  const input = { ownerUid: 'owner', callerUid: 'forged', sessionId: 'session', requestId: 'request', conversationId: 'conversation', question: 'Find the ticket.' }
  const send = (headers = {}, body = input) => fetch(base + '/api/folder-agent/answer', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, Authorization: 'Bearer owner-token', ...headers }, body: JSON.stringify(body),
  })
  assert.equal((await send({ Origin: 'https://evil.example' })).status, 403)
  assert.equal((await send({ Authorization: '' })).status, 401)
  verifiedUid = 'other-owner'
  assert.equal((await send()).status, 401)
  assert.equal(dispatched.length, 0)
  verifiedUid = 'owner'
  created = 0
  assert.equal((await send()).status, 403)
  created = Date.now()
  assert.equal((await send()).status, 200)
  assert.equal(dispatched.length, 1)
  assert.equal(dispatched[0].callerUid, 'real-caller')
  assert.equal(dispatched[0].conversationId, 'conversation')
})
