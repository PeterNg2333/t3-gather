import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before } from 'node:test'
import {
  clientFor,
  profile,
  clients,
  runId,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  writeBatch,
  terminate,
  setLogLevel,
  deleteApp,
  goOffline,
} from './security.fixture.mjs'

const denied = (operation) =>
  assert.rejects(operation, (error) => /permission.denied/i.test(`${error.code} ${error.message}`))
const memberRef = (client, uid = client.uid) => doc(client.firestore, 'members', uid)
const writeProfile = async (client) => {
  const target = memberRef(client)
  const previous = await getDoc(target)
  await setDoc(target, profile(previous.exists() ? { createdAt: previous.data().createdAt } : {}))
}
const dmId = () => `dm_${[clients.alice.uid, clients.bob.uid].sort().join('_')}`
const conversation = (client, id = dmId()) => doc(client.firestore, 'conversations', id)

const send = (
  client,
  { id = dmId(), body = 'hello', senderId = client.uid, headerChanges = {} } = {},
) => {
  const batch = writeBatch(client.firestore)
  batch.set(conversation(client, id), {
    type: 'dm',
    participantIds: [clients.alice.uid, clients.bob.uid],
    lastMessageText: 'hello',
    lastMessageAt: serverTimestamp(),
    lastSenderId: client.uid,
    ...headerChanges,
  })
  batch.set(doc(conversation(client, id), 'messages', randomUUID()), {
    senderId,
    body,
    createdAt: serverTimestamp(),
  })
  return batch.commit()
}

const room = (client, roomId, changes = {}) => ({
  gameId: 'qq-farm',
  roomId,
  schemaVersion: 1,
  revision: 1,
  updatedAt: serverTimestamp(),
  updatedBy: client.uid,
  state: { players: {} },
  ...changes,
})

const position = (changes = {}) => ({
  x: 10,
  y: 12,
  f: 'down',
  m: false,
  t: Date.now(),
  ...changes,
})
const projectile = (changes = {}) => ({
  k: 'snow',
  x: 10,
  y: 12,
  a: 90,
  t: Date.now(),
  n: 1,
  ...changes,
})

before(async () => {
  setLogLevel('silent')
  for (const [name, mode, claims] of [
    ['alice', 'google', { email: `security-alice-${runId}@team.example.com` }],
    ['bob', 'google', { email: `security-bob-${runId}@team.example.com` }],
    ['carol', 'google', { email: `security-carol-${runId}@team.example.com` }],
    ['exact-email', 'google', { email: 'alice@example.com' }],
    ['mallory', 'google'],
    ['anonymous', 'anonymous'],
    ['password', 'password'],
    ['signed-out', 'none'],
    ['corporate', 'google', { email: 'employee@TEAM.EXAMPLE.COM' }],
    ['subdomain', 'google', { email: 'employee@sub.team.example.com' }],
    ['lookalike', 'google', { email: 'employee@evilteam.example.com' }],
    [
      'unverified',
      'google',
      { email: `unverified${runId}@team.example.com`, email_verified: false },
    ],
  ]) {
    clients[name] = await clientFor(name, mode, claims)
  }
})

after(async () => {
  await Promise.all(
    Object.values(clients).map(async (client) => {
      goOffline(client.database)
      await Promise.all([terminate(client.firestore), deleteApp(client.app)])
    }),
  )
})

export { denied, memberRef, writeProfile, conversation, send, room, position, projectile }
