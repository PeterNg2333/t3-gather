import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase, get, goOffline, goOnline, ref, set, update } from 'firebase/database'
import { createGameServices } from '../web/src/firebase/game-store.ts'
import { answerInvite, inviteToGame, openChat, sendChat, trackPresence, watchChat, watchInvites, watchTeam } from '../web/src/firebase/team.ts'
import { changeFarm, crops } from '../web/src/games/farm/game.ts'
import { changeGomoku, parseWinningLine } from '../web/src/games/gomoku/game.ts'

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

  // Real turn-based PvP plugin (Gomoku) using the same shared room API and invitations.
  await inviteToGame(alice.db, uid, bob.player.uid, { gameId: 'gomoku', roomId })
  const gomokuInvites = await observe((next, fail) => watchInvites(bob.db, bob.player.uid, next, fail),
    values => values.some(item => item.gameId === 'gomoku' && item.roomId === roomId))
  const gomokuInvite = gomokuInvites.find(item => item.gameId === 'gomoku' && item.roomId === roomId)
  await answerInvite(bob.db, bob.player.uid, gomokuInvite.id, 'accepted')

  const aliceGomoku = createGameServices(alice.db, alice.player, 'gomoku').openRoom(roomId)
  const bobGomoku = createGameServices(bob.db, bob.player, 'gomoku').openRoom(roomId)
  const charlieGomoku = createGameServices(charlie.db, charlie.player, 'gomoku').openRoom(roomId)
  await Promise.all([
    aliceGomoku.transact((state, turn) => changeGomoku(state, { type: 'sit' }, turn)),
    bobGomoku.transact((state, turn) => changeGomoku(state, { type: 'sit' }, turn)),
  ])
  const startedGomoku = await observe((next, fail) => aliceGomoku.subscribe(next, fail), state => state?.status === 'playing')
  assert.equal(startedGomoku.round, 1)
  await assert.rejects(charlieGomoku.transact((state, turn) => changeGomoku(state, { type: 'sit' }, turn)))
  await assert.rejects(charlieGomoku.transact((state, turn) => changeGomoku(state, { type: 'place', row: 7, col: 7 }, turn)))

  const blackRoom = startedGomoku.players.B.uid === uid ? aliceGomoku : bobGomoku
  const whiteRoom = startedGomoku.players.B.uid === uid ? bobGomoku : aliceGomoku
  await assert.rejects(whiteRoom.transact((state, turn) => changeGomoku(state, { type: 'place', row: 7, col: 7 }, turn)))

  for (let i = 0; i < 5; i += 1) {
    await blackRoom.transact((state, turn) => changeGomoku(state, { type: 'place', row: 7, col: 3 + i }, turn))
    if (i < 4) {
      await whiteRoom.transact((state, turn) => changeGomoku(state, { type: 'place', row: 0, col: i }, turn))
    }
  }
  const finishedGomoku = await observe((next, fail) => bobGomoku.subscribe(next, fail), state => state?.status === 'finished')
  assert.equal(finishedGomoku.winner, 'B')
  assert.equal(finishedGomoku.finishReason, 'five')
  assert.equal(parseWinningLine(finishedGomoku.winningLine).length, 5)
  assert.equal(finishedGomoku.scores.B, 1)

  await blackRoom.transact((state, turn) => changeGomoku(state, { type: 'rematch' }, turn))
  await whiteRoom.transact((state, turn) => changeGomoku(state, { type: 'rematch' }, turn))
  const round2 = await observe((next, fail) => aliceGomoku.subscribe(next, fail), state => state?.round === 2 && state?.status === 'playing')
  assert.equal(round2.players.B.uid, startedGomoku.players.W.uid)
  assert.equal(round2.players.W.uid, startedGomoku.players.B.uid)
  assert.equal(round2.scores.W, 1)
  assert.ok((await readState(alice.db)).players[uid], 'Gomoku must use an independent save namespace from Garden.')
  console.log('PASS: Gomoku PvP plugin invitations, concurrent seating, turn lock, 5-in-a-row win, and color-swapping rematch.')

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
