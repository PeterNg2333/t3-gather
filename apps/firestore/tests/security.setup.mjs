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
  ref,
  update,
  databaseTimestamp,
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
  gameId: 'gomoku',
  roomId,
  schemaVersion: 1,
  revision: 1,
  updatedAt: serverTimestamp(),
  updatedBy: client.uid,
  state: { players: {} },
  ...changes,
})

const part = (client, roomId, partKey, changes = {}) => ({
  gameId: 'gomoku',
  roomId,
  partKey,
  schemaVersion: 1,
  revision: 1,
  updatedAt: serverTimestamp(),
  updatedBy: client.uid,
  state: { coins: 1 },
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
    ['dave', 'google', { email: `security-dave-${runId}@team.example.com` }],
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

const layer = (changes = {}) => ({
  piece: 'pillar',
  anchor: 'caster',
  depth: 'body',
  motion: 'rise',
  motif: 'none',
  sprite: 'none',
  color: 'primary',
  blend: 'add',
  scale: 1,
  count: 1,
  startMs: 0,
  durationMs: 1000,
  spin: 0,
  ...changes,
})
const effectSpec = (changes = {}) => ({
  v: 1,
  kind: 'effect',
  name: 'Golden Rain',
  palette: { primary: '#ffd24a', secondary: '#ff7ab8', glow: '#fff3b0', gradient: 'radial' },
  durationMs: 4000,
  shake: 0,
  flash: 0,
  layers: [layer()],
  ...changes,
})
const picture = (changes = {}) => ({
  size: 8,
  colors: ['#3b2314', '#ffffff'],
  rows: [
    '11111111',
    '12222221',
    '12222221',
    '12222221',
    '12222221',
    '12222221',
    '.122221.',
    '..1111..',
  ],
  ...changes,
})
const quotaWrite = (client, changes = {}, stamp = databaseTimestamp()) => ({
  [`aifxQuota/${client.uid}`]: {
    t: stamp,
    d: Math.floor(Date.now() / 86_400_000),
    c: 1,
    ...changes,
  },
})
const effectWrite = (client, spec = effectSpec(), changes = {}) => ({
  [`aifx/${client.uid}`]: { t: databaseTimestamp(), x: 10, y: 12, ...changes },
  [`aifxBody/${client.uid}`]: { t: changes.t ?? databaseTimestamp(), spec },
})
const castEffect = (client, spec, effectChanges = {}, quotaChanges = {}) =>
  update(ref(client.database), {
    ...effectWrite(client, spec, effectChanges),
    ...quotaWrite(client, quotaChanges),
  })

const skillSpec = ({ phases, ...changes } = {}) => ({
  v: 1,
  kind: 'skill',
  name: 'Ember Lance',
  flavor: 'A bright spear of heat.',
  skillKind: 'attack',
  element: 'fire',
  shape: 'line',
  rangeTiles: 6,
  radiusTiles: 0,
  delivery: 'projectile',
  castMs: 400,
  hits: 2,
  tickMs: 300,
  damage: 12,
  status: { type: 'knockback', magnitude: 2, durationMs: 0 },
  stacking: 'refresh',
  cooldownMs: 6000,
  palette: { primary: '#ff6a2a', secondary: '#ffc23a', glow: '#fff0b0', gradient: 'radial' },
  damageText: 'starburst',
  statusIcon: 'flames',
  shake: 1,
  flash: 1,
  ...changes,
  phases:
    typeof phases === 'string'
      ? phases
      : JSON.stringify(
          phases ?? {
            windup: [layer({ piece: 'aura' })],
            impact: [layer({ piece: 'burst' })],
            linger: [],
          },
        ),
})
const skillRef = (client, uid = client.uid) => doc(client.firestore, 'skills', uid)
const writeSkill = (client, spec = skillSpec(), changes = {}) =>
  setDoc(skillRef(client), { revision: 1, generatedAt: serverTimestamp(), spec, ...changes })

const backdateSkill = async (client, ageMs) => {
  const base = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${process.env.GCLOUD_PROJECT ?? 'demo-t3-gather'}/databases/(default)/documents/skills/${client.uid}`
  const response = await fetch(`${base}?updateMask.fieldPaths=generatedAt`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: { generatedAt: { timestampValue: new Date(Date.now() - ageMs).toISOString() } },
    }),
  })
  assert.equal(response.status, 200, await response.text())
}
const saveAgain = (client, name) =>
  setDoc(skillRef(client), {
    revision: 2,
    generatedAt: serverTimestamp(),
    spec: skillSpec({ name }),
  })

export {
  picture,
  backdateSkill,
  saveAgain,
  denied,
  memberRef,
  writeProfile,
  conversation,
  send,
  room,
  part,
  position,
  projectile,
  layer,
  effectSpec,
  quotaWrite,
  effectWrite,
  castEffect,
  skillSpec,
  skillRef,
  writeSkill,
}
