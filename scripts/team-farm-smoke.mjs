import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase, get, goOffline, goOnline, ref, set, update } from 'firebase/database'
import { createGameServices } from '../web/src/firebase/game-store.ts'
import { answerInvite, inviteToGame, openChat, sendChat, trackPresence, watchChat, watchInvites, watchTeam } from '../web/src/firebase/team.ts'
import { changeFarm, crops } from '../web/src/games/farm/game.ts'

// All identities and admin writes in this check belong to local emulators.
const projectId = 'demo-t3-gather'
const namespace = projectId + '-default-rtdb'
const apps = []
const cleanup = []
const roomId = 'smoke-' + randomUUID()
const deadline = setTimeout(() => { console.error('Gather smoke check timed out.'); process.exit(1) }, 60000)
async function user(name, member = true) {
  const app = initializeApp({ projectId, apiKey: 'demo-key', databaseURL: 'https://' + namespace + '.firebaseio.com' }, name + roomId)
  apps.push(app)
  const auth = getAuth(app)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const email = name + roomId + '@example.test'
  const { user } = await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true })))
  const db = getDatabase(app)
  connectDatabaseEmulator(db, '127.0.0.1', 9000)
  if (member) {
    const response = await fetch('http://127.0.0.1:9000/gatherMembers/' + user.uid + '.json?ns=' + namespace, {
      method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: 'true',
    })
    assert.ok(response.ok)
  }
  return { db, player: { uid: user.uid, name } }
}
function observe(subscribe, matches) {
  return new Promise((resolve, reject) => {
    let off = () => {}
    const timer = setTimeout(() => { off(); reject(new Error('Subscription did not reach the expected state.')) }, 12000)
    off = subscribe(value => {
      if (matches(value)) { clearTimeout(timer); off(); resolve(value) }
    }, reject)
    cleanup.push(() => { clearTimeout(timer); off() })
  })
}
const readState = async db => (await get(ref(db, 'gatherGames/farm/' + roomId + '/state'))).val()
try {
  const alice = await user('Alice')
  const bob = await user('Bob')
  const charlie = await user('Charlie')
  const outsider = await user('Outsider', false)
  const uid = alice.player.uid
  assert.equal((await get(ref(alice.db, 'gatherMembers/' + uid))).val(), true)
  await assert.rejects(set(ref(outsider.db, 'gatherMembers/' + outsider.player.uid), true))
  await assert.rejects(get(ref(bob.db, 'gatherMembers/' + uid)))

  const presence = trackPresence(alice.db, alice.player, error => { throw error })
  cleanup.push(() => presence.stop())
  const secondTab = trackPresence(alice.db, alice.player, error => { throw error })
  cleanup.push(() => secondTab.stop())
  presence.activity('Playing Garden')
  await observe((next, fail) => watchTeam(bob.db, next, fail), people => people.some(person => person.uid === uid && person.online))
  await presence.stop()
  assert.ok((await get(ref(bob.db, 'gatherPresence/' + uid))).exists(), 'Closing one tab must preserve another tab’s presence.')
  const offline = observe((next, fail) => watchTeam(bob.db, next, fail), people => people.some(person => person.uid === uid && !person.online))
  goOffline(alice.db)
  await offline
  goOnline(alice.db)
  await observe((next, fail) => watchTeam(bob.db, next, fail), people => people.some(person => person.uid === uid && person.online))
  await assert.rejects(set(ref(bob.db, 'gatherProfiles/' + uid), { name: 'Forged' }))
  console.log('PASS: team directory, multi-tab presence, disconnect and reconnect, profile ownership.')

  const chatId = await openChat(alice.db, uid, bob.player.uid)
  assert.equal(await openChat(bob.db, bob.player.uid, uid), chatId)
  await sendChat(alice.db, chatId, uid, 'Meet me in the garden.')
  await observe((next, fail) => watchChat(bob.db, chatId, next, fail), messages => messages.at(-1)?.text === 'Meet me in the garden.')
  await assert.rejects(get(ref(charlie.db, 'gatherChats/' + chatId)))
  await assert.rejects(sendChat(bob.db, chatId, uid, 'Forged sender'))
  await assert.rejects(get(ref(outsider.db, 'gatherProfiles')))
  console.log('PASS: persistent direct chat, two participants only, rejected sender spoofing and non-members.')

  await inviteToGame(alice.db, uid, bob.player.uid, { gameId: 'farm', roomId, playerId: uid })
  const invites = await observe((next, fail) => watchInvites(bob.db, bob.player.uid, next, fail), values => values.some(item => item.roomId === roomId))
  const invitation = invites.find(item => item.roomId === roomId)
  await assert.rejects(answerInvite(alice.db, bob.player.uid, invitation.id, 'accepted'))
  await answerInvite(bob.db, bob.player.uid, invitation.id, 'accepted')
  assert.equal((await get(ref(bob.db, 'gatherInvites/' + bob.player.uid + '/' + invitation.id + '/status'))).val(), 'accepted')
  console.log('PASS: game and farm-visit invitations, recipient-only acceptance.')

  const aliceRoom = createGameServices(alice.db, alice.player, 'farm').openRoom(roomId)
  const bobRoom = createGameServices(bob.db, bob.player, 'farm').openRoom(roomId)
  const charlieRoom = createGameServices(charlie.db, charlie.player, 'farm').openRoom(roomId)
  await Promise.all([aliceRoom, bobRoom, charlieRoom].map(room => room.transact((state, turn) => changeFarm(state, { type: 'join' }, turn))))
  let state = await readState(alice.db)
  assert.equal(Object.keys(state.players).length, 3, 'Concurrent joins must preserve every farm.')
  await aliceRoom.transact((state, turn) => changeFarm(state, { type: 'plant', plotId: 'plot-0', cropId: 'radish' }, turn))
  await assert.rejects(bobRoom.transact((state, turn) => changeFarm(state, { type: 'steal', ownerId: uid, plotId: 'plot-0' }, turn)))
  const before = await readState(alice.db)
  assert.equal(before.players[uid].coins, 30 - crops.radish.cost)
  // Seed an older planting timestamp to model time passing while every view is closed.
  await aliceRoom.transact((state, turn) => {
    const next = structuredClone(state)
    next.players[uid].plots['plot-0'].plantedAt = turn.now - 31000
    return next
  })
  const refreshedRoom = createGameServices(alice.db, alice.player, 'farm').openRoom(roomId)
  await observe((next, fail) => refreshedRoom.subscribe(next, fail), state => state?.players?.[uid]?.plots['plot-0']?.cropId === 'radish')
  await bobRoom.transact((state, turn) => changeFarm(state, { type: 'steal', ownerId: uid, plotId: 'plot-0' }, turn))
  await assert.rejects(bobRoom.transact((state, turn) => changeFarm(state, { type: 'steal', ownerId: uid, plotId: 'plot-0' }, turn)))
  const results = await Promise.allSettled([
    aliceRoom.transact((state, turn) => changeFarm(state, { type: 'harvest', plotId: 'plot-0' }, turn)),
    charlieRoom.transact((state, turn) => changeFarm(state, { type: 'steal', ownerId: uid, plotId: 'plot-0' }, turn)),
    bobRoom.transact((state, turn) => changeFarm(state, { type: 'steal', ownerId: uid, plotId: 'plot-0' }, turn)),
  ])
  assert.equal(results[0].status, 'fulfilled')
  assert.equal(results[2].status, 'rejected')
  state = await readState(alice.db)
  assert.equal(Object.values(state.players).reduce((sum, farm) => sum + farm.inventory.radish, 0), crops.radish.yield)
  assert.equal(state.players[uid].plots['plot-0'].cropId, '')
  assert.equal(state.players[bob.player.uid].inventory.radish, 1)
  const harvest = state.players[uid].inventory.radish
  await aliceRoom.transact((state, turn) => changeFarm(state, { type: 'sell', cropId: 'radish' }, turn))
  state = await readState(alice.db)
  assert.equal(state.players[uid].coins, 30 - crops.radish.cost + harvest * crops.radish.price)
  assert.equal(state.players[uid].inventory.radish, 0)
  await assert.rejects(get(ref(outsider.db, 'gatherGames/farm/' + roomId)))
  await assert.rejects(set(ref(bob.db, 'gatherGames/farm/' + roomId + '/state'), { reset: true }))
  await assert.rejects(update(ref(bob.db, 'gatherGames/farm/' + roomId), { updatedBy: uid }))
  console.log('PASS: database saves, concurrent joins, offline growth, one steal per visitor, atomic harvest/steal, crop conservation and sales.')

  // A second game uses the same port and a different room/state schema.
  const match = createGameServices(alice.db, alice.player, 'turn-demo').openRoom(roomId)
  await match.transact(() => ({ turn: uid, score: 0 }))
  await match.transact((state, turn) => ({ turn: bob.player.uid, score: state.score + 1, actor: turn.player.uid }))
  const bobMatch = createGameServices(bob.db, bob.player, 'turn-demo').openRoom(roomId)
  const advanceTurn = (state, turn) => {
    if (state.turn !== turn.player.uid) throw new Error('Wait for your turn.')
    return { turn: uid, score: state.score + 1 }
  }
  await assert.rejects(match.transact(advanceTurn))
  await bobMatch.transact(advanceTurn)
  const matchState = await observe((next, fail) => match.subscribe(next, fail), state => state?.score === 2)
  assert.equal(matchState.turn, uid)
  assert.ok((await readState(alice.db)).players[uid], 'Another game must have an independent save namespace.')
  console.log('PASS: a separate turn-based game schema uses the shared room API without changing the core.')

  // Queue two claims against the same cached state to force a losing callback to rerun.
  const retryAlice = createGameServices(alice.db, alice.player, 'retry-check').openRoom(roomId)
  const retryBob = createGameServices(bob.db, bob.player, 'retry-check').openRoom(roomId)
  await retryAlice.transact(() => ({ tokens: 1 }))
  const pinAlice = retryAlice.subscribe(() => {}, error => { throw error })
  const pinBob = retryBob.subscribe(() => {}, error => { throw error })
  cleanup.push(() => { goOnline(alice.db); goOnline(bob.db); pinAlice(); pinBob() })
  await Promise.all([retryAlice, retryBob].map(room =>
    observe((next, fail) => room.subscribe(next, fail), state => state?.tokens === 1)))
  goOffline(alice.db); goOffline(bob.db)
  let calls = 0
  let prepared
  const bothPrepared = new Promise(resolve => { prepared = resolve })
  const claim = state => {
    calls += 1
    if (calls === 2) prepared()
    if (!state.tokens) throw new Error('The last token was already claimed.')
    return { tokens: state.tokens - 1 }
  }
  const claims = Promise.allSettled([retryAlice.transact(claim), retryBob.transact(claim)])
  await bothPrepared
  goOnline(alice.db); goOnline(bob.db)
  const outcomes = await claims
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal(outcomes.filter(result => result.status === 'rejected').length, 1)
  assert.ok(calls >= 3, 'A competing write must exercise the SDK retry callback.')
  await assert.rejects(retryAlice.transact(() => ({ invalid: undefined })), /JSON values/)
  await retryAlice.transact(state => ({ ...state, recovered: true }))
  console.log('PASS: rejected reducers settle after a forced transaction retry, and invalid saves leave the room usable.')
} finally {
  clearTimeout(deadline)
  for (const close of cleanup.reverse()) await close()
  await Promise.all(apps.map(deleteApp))
}
process.exit(0)
