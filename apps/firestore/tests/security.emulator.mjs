import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'node:test'
import {
  profile,
  clients,
  runId,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  get,
  ref,
  remove,
  set,
  update,
  databaseTimestamp,
} from './security.fixture.mjs'
import {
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
  backdateSkill,
  saveAgain,
  picture,
} from './security.setup.mjs'

describe('verified Google allowlist and profile boundaries', () => {
  it('allows an exact email outside the corporate domain', async () => {
    await getDoc(memberRef(clients['exact-email']))
    await get(ref(clients['exact-email'].database, 'status'))
  })

  it('allows a valid profile and a teammate read', async () => {
    await writeProfile(clients.alice)
    assert.equal(
      (await getDoc(memberRef(clients.bob, clients.alice.uid))).data().displayName,
      'Alice',
    )
  })

  it('allows a verified Google account from the exact corporate domain regardless of case', async () => {
    await writeProfile(clients.corporate)
    await get(ref(clients.corporate.database, 'status'))
  })

  for (const name of [
    'mallory',
    'anonymous',
    'password',
    'signed-out',
    'subdomain',
    'lookalike',
    'unverified',
  ]) {
    it(`rejects ${name} Firestore reads and RTDB reads`, async () => {
      await denied(getDoc(memberRef(clients[name], clients.alice.uid)))
      await denied(get(ref(clients[name].database, 'status')))
    })
  }

  it('rejects profile impersonation and unknown profile fields', async () => {
    await denied(setDoc(memberRef(clients.bob, clients.alice.uid), profile()))
    await denied(
      updateDoc(memberRef(clients.alice), { role: 'admin', updatedAt: serverTimestamp() }),
    )
  })

  for (const [label, changes] of [
    ['empty name', { displayName: '' }],
    ['oversized name', { displayName: 'a'.repeat(81) }],
    ['oversized personal status', { statusText: 'a'.repeat(81) }],
    ['non-text personal status', { statusText: 123 }],
    ['invalid tint', { avatar: { presetId: 'avatar-1', tint: 'red' } }],
    ['unknown avatar field', { avatar: { presetId: 'avatar-1', admin: true } }],
    ['oversized avatar preset', { avatar: { presetId: 'a'.repeat(65) } }],
    ['character below half a tile', { appearanceHeightTiles: 0.4 }],
    ['character above three tiles', { appearanceHeightTiles: 3.1 }],
    ['non-number character height', { appearanceHeightTiles: '2' }],
  ]) {
    it(`rejects a profile with ${label}`, () =>
      denied(updateDoc(memberRef(clients.alice), { ...changes, updatedAt: serverTimestamp() })))
  }

  it('stores an owner-only character height within the allowed range', async () => {
    for (const appearanceHeightTiles of [0.5, 1.5, 3]) {
      await updateDoc(memberRef(clients.alice), {
        appearanceHeightTiles,
        updatedAt: serverTimestamp(),
      })
      assert.equal(
        (await getDoc(memberRef(clients.bob, clients.alice.uid))).data().appearanceHeightTiles,
        appearanceHeightTiles,
      )
    }
    await denied(
      updateDoc(memberRef(clients.bob, clients.alice.uid), {
        appearanceHeightTiles: 1,
        updatedAt: serverTimestamp(),
      }),
    )
  })

  it('preserves createdAt on profile updates and isolates read cursors', async () => {
    await denied(
      updateDoc(memberRef(clients.alice), {
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    )
    await denied(
      setDoc(doc(clients.bob.firestore, 'userState', clients.alice.uid), { readCursors: {} }),
    )
    await setDoc(doc(clients.alice.firestore, 'userState', clients.alice.uid), {
      readCursors: { 'team-general': 1 },
    })
    await denied(getDoc(doc(clients.bob.firestore, 'userState', clients.alice.uid)))
  })

  it('shares a bounded personal status while keeping account update receipts private', async () => {
    await updateDoc(memberRef(clients.alice), {
      statusText: 'Planting today',
      updatedAt: serverTimestamp(),
    })
    assert.equal(
      (await getDoc(memberRef(clients.bob, clients.alice.uid))).data().statusText,
      'Planting today',
    )
    const state = doc(clients.alice.firestore, 'userState', clients.alice.uid)
    await updateDoc(state, { updateLogRead: { releaseId: 'release-1', revision: 2 } })
    await updateDoc(state, { readCursors: { 'team-general': 2 } })
    assert.equal((await getDoc(state)).data().updateLogRead.releaseId, 'release-1')
    await denied(updateDoc(state, { updateLogRead: { releaseId: '', revision: 3 } }))
    await denied(updateDoc(state, { updateLogRead: { releaseId: 'x'.repeat(101), revision: 3 } }))
    await denied(updateDoc(state, { updateLogRead: { releaseId: 'old-release', revision: 1 } }))
    await denied(updateDoc(state, { updateLogRead: { releaseId: 'other-release', revision: 2 } }))
    await denied(setDoc(state, { readCursors: {} }))
    await denied(
      updateDoc(doc(clients.bob.firestore, 'userState', clients.alice.uid), {
        updateLogRead: { releaseId: 'release-2', revision: 3 },
      }),
    )
    await updateDoc(memberRef(clients.alice), { statusText: '', updatedAt: serverTimestamp() })
  })

  it('shares quota-backed avatar references and rejects inline upload bypasses', async () => {
    const target = memberRef(clients.alice)
    const avatar = { presetId: 'avatar-1', assetId: 'avatar-test' }
    await updateDoc(target, { avatar, updatedAt: serverTimestamp() })
    assert.deepEqual(
      (await getDoc(memberRef(clients.bob, clients.alice.uid))).data().avatar,
      avatar,
    )
    for (const customImageUrl of [
      'data:image/svg+xml,<svg/>',
      'data:image/png;base64,' + 'A'.repeat(196608),
    ]) {
      await denied(
        updateDoc(target, { avatar: { ...avatar, customImageUrl }, updatedAt: serverTimestamp() }),
      )
    }
    const mounted = { ...avatar, mountAssetId: 'mount-test' }
    await updateDoc(target, { avatar: mounted, updatedAt: serverTimestamp() })
    assert.deepEqual(
      (await getDoc(memberRef(clients.bob, clients.alice.uid))).data().avatar,
      mounted,
    )
    for (const mountAssetId of ['../escape', '', 7]) {
      await denied(
        updateDoc(target, { avatar: { ...avatar, mountAssetId }, updatedAt: serverTimestamp() }),
      )
    }
    await denied(
      updateDoc(target, {
        avatar: { ...avatar, customMountImageUrl: 'https://example.com/a.png' },
        updatedAt: serverTimestamp(),
      }),
    )
    await updateDoc(target, { avatar: { presetId: 'avatar-1' }, updatedAt: serverTimestamp() })
    assert.equal(
      (await getDoc(memberRef(clients.bob, clients.alice.uid))).data().avatar.customImageUrl,
      undefined,
    )
  })
})

describe('shared scene artwork', () => {
  it('shares, restores and validates object overrides without changing the base layout', async () => {
    const id = 'office--desk-security'
    const target = doc(clients.alice.firestore, 'sceneObjects', id)
    const artwork = {
      skinId: 'office',
      targetId: 'desk-security',
      name: 'Desk',
      assetId: 'furniture-test',
      assetOwnerId: clients.alice.uid,
      x: 4,
      y: 4,
      w: 1,
      h: 1,
      template: 'computer',
      enabled: true,
      updatedBy: clients.alice.uid,
      updatedAt: serverTimestamp(),
    }
    await setDoc(target, artwork)
    assert.equal(
      (await getDoc(doc(clients.bob.firestore, 'sceneObjects', id))).data().enabled,
      true,
    )
    for (const changes of [
      { imageUrl: 'https://example.com/image.svg' },
      { x: -1 },
      { w: 5 },
      { template: 'executable' },
      { updatedBy: clients.bob.uid },
      { skinId: 'other' },
    ])
      await denied(setDoc(target, { ...artwork, ...changes }))
    await denied(setDoc(doc(clients.mallory.firestore, 'sceneObjects', id), artwork))
    await updateDoc(target, { enabled: false, updatedAt: serverTimestamp() })
    assert.equal(
      (await getDoc(doc(clients.bob.firestore, 'sceneObjects', id))).data().enabled,
      false,
    )
  })
})

describe('private atomic chat writes', () => {
  it('allows two participants to exchange messages and rejects a third reader', async () => {
    await send(clients.alice)
    assert.equal((await getDoc(conversation(clients.bob))).data().lastSenderId, clients.alice.uid)
    await denied(getDoc(conversation(clients.carol)))
    await denied(send(clients.carol))
  })

  it('rejects forged participants, sender IDs, and unknown header fields', async () => {
    await denied(
      send(clients.alice, {
        headerChanges: { participantIds: [clients.alice.uid, clients.carol.uid] },
      }),
    )
    await denied(send(clients.alice, { senderId: clients.bob.uid }))
    await denied(send(clients.alice, { headerChanges: { role: 'admin' } }))
  })

  it('rejects a message without an atomic header update', () =>
    denied(
      setDoc(doc(conversation(clients.alice), 'messages', randomUUID()), {
        senderId: clients.alice.uid,
        body: 'orphan',
        createdAt: serverTimestamp(),
      }),
    ))

  it('rejects an atomic header that attributes the message to another sender', () =>
    denied(send(clients.alice, { headerChanges: { lastSenderId: clients.bob.uid } })))

  it('rejects a duplicate-participant DM ID', () =>
    denied(
      send(clients.alice, {
        id: `dm_${clients.alice.uid}_${clients.alice.uid}`,
        headerChanges: { participantIds: [clients.alice.uid, clients.alice.uid] },
      }),
    ))

  it('rejects empty and oversized messages', async () => {
    await denied(send(clients.alice, { body: '' }))
    await denied(send(clients.alice, { body: 'x'.repeat(2001) }))
  })
})

describe('game room envelope integrity', () => {
  it('allows revision one, then requires exactly one revision and the current writer', async () => {
    const roomId = `security-${runId}`
    const target = doc(clients.alice.firestore, 'gameRooms', `gomoku__${roomId}`)
    await setDoc(target, room(clients.alice, roomId))
    await denied(setDoc(target, room(clients.alice, roomId, { revision: 3 })))
    await denied(
      setDoc(target, room(clients.alice, roomId, { revision: 2, updatedBy: clients.bob.uid })),
    )
    await setDoc(target, room(clients.alice, roomId, { revision: 2 }))
  })

  it('rejects malformed identity and unknown envelope fields', async () => {
    const roomId = `bad-${runId}`
    const target = doc(clients.alice.firestore, 'gameRooms', `gomoku__${roomId}`)
    await denied(setDoc(target, room(clients.alice, 'different')))
    await denied(setDoc(target, room(clients.alice, roomId, { extra: true })))
    await denied(setDoc(target, room(clients.alice, roomId, { revision: 0 })))
  })

  it('rejects nonpositive schema versions', () => {
    const roomId = `schema-${runId}`
    return denied(
      setDoc(
        doc(clients.alice.firestore, 'gameRooms', `gomoku__${roomId}`),
        room(clients.alice, roomId, { schemaVersion: 0 }),
      ),
    )
  })
})

describe('partitioned room parts', () => {
  const partitionBoard = (client, roomId, changes = {}) =>
    room(client, roomId, {
      syncVersion: 1,
      maxParts: 50,
      partWriters: 'any-member',
      partKeys: [clients.alice.uid, clients.bob.uid, clients.carol.uid],
      ...changes,
    })
  const boardRef = (client, roomId) =>
    doc(client.firestore, 'gameRooms', `gomoku__${roomId}__parts`)
  const partRef = (client, roomId, partKey) =>
    doc(client.firestore, 'gameRooms', `gomoku__${roomId}__parts`, 'parts', partKey)
  const createRoom = async (client, roomId, partKey, boardChanges = {}, partChanges = {}) => {
    const batch = writeBatch(client.firestore)
    batch.set(boardRef(client, roomId), partitionBoard(client, roomId, boardChanges))
    batch.set(partRef(client, roomId, partKey), part(client, roomId, partKey, partChanges))
    await batch.commit()
  }

  it('creates a board and a part atomically, then lets any member update a part by one revision', async () => {
    const roomId = `parts-${runId}`
    await createRoom(clients.alice, roomId, clients.alice.uid)
    const target = partRef(clients.bob, roomId, clients.alice.uid)
    assert.equal((await getDoc(target)).data().state.coins, 1)
    await denied(setDoc(target, part(clients.bob, roomId, clients.alice.uid, { revision: 3 })))
    await denied(setDoc(target, part(clients.bob, roomId, clients.alice.uid, { revision: 1 })))
    await setDoc(target, part(clients.bob, roomId, clients.alice.uid, { revision: 2 }))
    await setDoc(
      partRef(clients.bob, roomId, clients.bob.uid),
      part(clients.bob, roomId, clients.bob.uid),
    )
  })

  it('rejects a part without its board and a part that does not start at revision one', async () => {
    const roomId = `orphan-${runId}`
    await denied(
      setDoc(
        partRef(clients.alice, roomId, clients.alice.uid),
        part(clients.alice, roomId, clients.alice.uid),
      ),
    )
    await denied(createRoom(clients.alice, roomId, clients.alice.uid, {}, { revision: 2 }))
  })

  it('rejects forged identities, unknown fields, bad keys, and oversized state', async () => {
    const roomId = `part-shape-${runId}`
    await setDoc(boardRef(clients.alice, roomId), partitionBoard(clients.alice, roomId))
    const key = clients.alice.uid
    const target = partRef(clients.alice, roomId, key)
    const wide = Object.fromEntries(Array.from({ length: 65 }, (_, index) => [`f${index}`, 1]))
    for (const changes of [
      { partKey: 'someone-else' },
      { roomId: 'other-room' },
      { gameId: 'other-game' },
      { updatedBy: clients.bob.uid },
      { schemaVersion: 0 },
      { extra: true },
      { state: 'not-a-map' },
      { state: wide },
    ]) {
      await denied(setDoc(target, part(clients.alice, roomId, key, changes)))
    }
    await denied(
      setDoc(partRef(clients.alice, roomId, 'bad.key'), part(clients.alice, roomId, 'bad.key')),
    )
    await setDoc(target, part(clients.alice, roomId, key))
  })

  it('owner-only boards let each player write only their own part', async () => {
    const roomId = `owner-${runId}`
    await createRoom(clients.alice, roomId, clients.alice.uid, { partWriters: 'owner-only' })
    await denied(
      setDoc(
        partRef(clients.bob, roomId, clients.alice.uid),
        part(clients.bob, roomId, clients.alice.uid, { revision: 2 }),
      ),
    )
    await denied(
      setDoc(
        partRef(clients.bob, roomId, clients.carol.uid),
        part(clients.bob, roomId, clients.carol.uid),
      ),
    )
    await setDoc(
      partRef(clients.bob, roomId, clients.bob.uid),
      part(clients.bob, roomId, clients.bob.uid),
    )
    assert.equal(
      (await getDoc(partRef(clients.carol, roomId, clients.bob.uid))).data().updatedBy,
      clients.bob.uid,
    )
  })

  it('keeps partWriters fixed once a board declares it and rejects unknown values', async () => {
    const roomId = `writers-${runId}`
    const target = boardRef(clients.alice, roomId)
    await denied(setDoc(target, partitionBoard(clients.alice, roomId, { partWriters: 'everyone' })))
    await setDoc(target, partitionBoard(clients.alice, roomId, { partWriters: 'owner-only' }))
    const teammateTarget = boardRef(clients.bob, roomId)
    await denied(setDoc(teammateTarget, partitionBoard(clients.bob, roomId, { revision: 2 })))
    await denied(
      setDoc(
        teammateTarget,
        partitionBoard(clients.bob, roomId, { revision: 2, partWriters: 'any-member' }),
      ),
    )
    await setDoc(
      teammateTarget,
      partitionBoard(clients.bob, roomId, { revision: 2, partWriters: 'owner-only' }),
    )
  })

  it('keeps legacy single-document rooms writable without partWriters', async () => {
    const roomId = `legacy-${runId}`
    const target = doc(clients.alice.firestore, 'gameRooms', `gomoku__${roomId}`)
    await setDoc(target, room(clients.alice, roomId))
    await setDoc(
      doc(clients.bob.firestore, 'gameRooms', `gomoku__${roomId}`),
      room(clients.bob, roomId, { revision: 2 }),
    )
  })

  it('freezes legacy writes after a partitioned board exists', async () => {
    const roomId = `frozen-${runId}`
    const old = doc(clients.alice.firestore, 'gameRooms', `gomoku__${roomId}`)
    await setDoc(old, room(clients.alice, roomId))
    await createRoom(clients.alice, roomId, clients.alice.uid)
    await denied(setDoc(old, room(clients.alice, roomId, { revision: 2 })))
    assert.equal((await getDoc(old)).data().revision, 1)
  })

  it('enforces the materialized part cap and preserves registered keys', async () => {
    const roomId = `capacity-${runId}`
    await createRoom(clients.alice, roomId, clients.alice.uid, {
      maxParts: 1,
      partKeys: [clients.alice.uid],
    })
    await denied(
      setDoc(
        partRef(clients.bob, roomId, clients.bob.uid),
        part(clients.bob, roomId, clients.bob.uid),
      ),
    )
    for (const changes of [
      { maxParts: 2 },
      { partKeys: [] },
      { partKeys: [clients.alice.uid, clients.bob.uid] },
      { partKeys: [clients.alice.uid, clients.alice.uid] },
    ]) {
      await denied(
        setDoc(
          boardRef(clients.alice, roomId),
          partitionBoard(clients.alice, roomId, {
            revision: 2,
            maxParts: 1,
            partKeys: [clients.alice.uid],
            ...changes,
          }),
        ),
      )
    }
  })

  it('validates token namespaces, integral bounds and token count on parts', async () => {
    const roomId = `balances-${runId}`
    await createRoom(clients.alice, roomId, clients.alice.uid)
    const target = partRef(clients.alice, roomId, clients.alice.uid)
    for (const balances of [
      { 'gomoku.points': -1 },
      { 'gomoku.points': 0.5 },
      { 'gomoku.points': 9007199254740992 },
      { 'other.points': 1 },
      { invalid: 1 },
      Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`gomoku.token-${index}`, 0])),
    ]) {
      await denied(
        setDoc(target, part(clients.alice, roomId, clients.alice.uid, { revision: 2, balances })),
      )
    }
    await setDoc(
      target,
      part(clients.alice, roomId, clients.alice.uid, {
        revision: 2,
        balances: { 'gomoku.points': 0, 'gomoku.badges': 9007199254740991 },
      }),
    )
  })

  it('rejects part reads and writes from accounts outside the allowlist', async () => {
    const roomId = `outsider-${runId}`
    await createRoom(clients.alice, roomId, clients.alice.uid)
    await denied(getDoc(partRef(clients.mallory, roomId, clients.alice.uid)))
    await denied(
      setDoc(
        partRef(clients.mallory, roomId, clients.mallory.uid),
        part(clients.mallory, roomId, clients.mallory.uid),
      ),
    )
  })
})

describe('partitioned Farm saves', () => {
  const farmBoard = (client, roomId, changes = {}) => ({
    ...room(client, roomId),
    gameId: 'qq-farm',
    syncVersion: 1,
    maxParts: 50,
    partWriters: 'any-member',
    partKeys: [clients.alice.uid],
    state: { seats: { [clients.alice.uid]: 0 }, nextSeat: 1 },
    ...changes,
  })
  const farmPart = (client, roomId, changes = {}) => ({
    ...part(client, roomId, clients.alice.uid),
    gameId: 'qq-farm',
    state: { uid: clients.alice.uid, seat: 0 },
    balances: { 'qq-farm.coins': 10_000_000, 'qq-farm.t3-vouchers': 1_000_000 },
    ...changes,
  })
  const refs = (roomId) => ({
    board: doc(clients.alice.firestore, 'gameRooms', `qq-farm__${roomId}__parts`),
    part: doc(
      clients.alice.firestore,
      'gameRooms',
      `qq-farm__${roomId}__parts`,
      'parts',
      clients.alice.uid,
    ),
  })

  it('accepts existing large balances outside state and freezes the legacy save', async () => {
    const roomId = `farm-migrate-${runId}`
    const old = doc(clients.alice.firestore, 'gameRooms', `qq-farm__${roomId}`)
    const legacy = room(clients.alice, roomId, {
      gameId: 'qq-farm',
      state: { schemaVersion: 1, players: { [clients.alice.uid]: { uid: clients.alice.uid } } },
    })
    await setDoc(old, legacy)
    const target = refs(roomId)
    const batch = writeBatch(clients.alice.firestore)
    batch.set(target.board, farmBoard(clients.alice, roomId))
    batch.set(target.part, farmPart(clients.alice, roomId))
    await batch.commit()
    await denied(setDoc(old, { ...legacy, revision: 2 }))
    assert.equal((await getDoc(target.part)).data().balances['qq-farm.t3-vouchers'], 1_000_000)
  })

  it('rejects seat reassignment, missing balances, identity changes and duplicate state balances', async () => {
    const roomId = `farm-guard-${runId}`
    const target = refs(roomId)
    await setDoc(target.board, farmBoard(clients.alice, roomId))
    for (const changes of [
      { state: { uid: clients.bob.uid, seat: 0 } },
      { state: { uid: clients.alice.uid, seat: 1 } },
      { state: { uid: clients.alice.uid, seat: 0, coins: 1 } },
      { balances: { 'qq-farm.coins': 0 } },
      { balances: { 'qq-farm.coins': 0, 'qq-farm.t3-vouchers': 0, 'qq-farm.extra': 1 } },
    ])
      await denied(setDoc(target.part, farmPart(clients.alice, roomId, changes)))
    for (const state of [
      { seats: {}, nextSeat: 0 },
      { seats: { [clients.alice.uid]: 1 }, nextSeat: 2 },
      { seats: { [clients.alice.uid]: 0 }, nextSeat: 51 },
    ])
      await denied(setDoc(target.board, farmBoard(clients.alice, roomId, { revision: 2, state })))
    await setDoc(
      target.part,
      farmPart(clients.alice, roomId, {
        balances: { 'qq-farm.coins': 0, 'qq-farm.t3-vouchers': 0 },
      }),
    )
  })
})

describe('presence and projectile payload boundaries', () => {
  it('shares stationary character actions and rejects actions while moving', async () => {
    const target = ref(clients.alice.database, `pos/${clients.alice.uid}`)
    await set(target, position({ action: 'working' }))
    assert.equal(
      (await get(ref(clients.bob.database, `pos/${clients.alice.uid}`))).val().action,
      'working',
    )
    await denied(set(target, position({ action: 'working', m: true })))
    await denied(set(target, position({ action: 'INVALID ACTION' })))
    await set(target, position({ m: true }))
    assert.equal(
      (await get(ref(clients.bob.database, `pos/${clients.alice.uid}`))).val().action,
      undefined,
    )
  })
  it('allows own position, projectile, and disconnect cleanup; rejects impersonation', async () => {
    const { alice, bob } = clients
    await set(ref(alice.database, `pos/${alice.uid}`), position())
    await set(ref(alice.database, `fx/${alice.uid}`), projectile())
    await denied(set(ref(bob.database, `pos/${alice.uid}`), position()))
    await denied(remove(ref(bob.database, `fx/${alice.uid}`)))
    await remove(ref(alice.database, `fx/${alice.uid}`))
  })

  it('relays arena packets only from the sender to the recipient inbox', async () => {
    const { alice, bob, carol, mallory } = clients
    const channel = `relay/water-balloon-arena~arena~${runId}`
    const outbox = ref(alice.database, `${channel}/${bob.uid}/${alice.uid}`)
    await set(outbox, '{"s":0,"p":[]}')
    assert.equal(
      (await get(ref(bob.database, `${channel}/${bob.uid}`))).val()[alice.uid],
      '{"s":0,"p":[]}',
    )
    await denied(get(ref(carol.database, `${channel}/${bob.uid}`)))
    await denied(get(ref(mallory.database, `${channel}/${mallory.uid}`)))
    await denied(get(ref(alice.database, 'relay')))
    await denied(set(ref(carol.database, `${channel}/${bob.uid}/${alice.uid}`), 'forged'))
    await denied(set(ref(mallory.database, `${channel}/${bob.uid}/${mallory.uid}`), 'outsider'))
    await denied(set(outbox, 42))
    await denied(set(outbox, 'x'.repeat(16_001)))
    await set(outbox, 'x'.repeat(16_000))
    for (const invalid of ['arena', 'Water~arena', `water-balloon-arena~${'x'.repeat(129)}`]) {
      await denied(set(ref(alice.database, `relay/${invalid}/${bob.uid}/${alice.uid}`), 'x'))
    }
    await denied(set(ref(bob.database, `${channel}/${bob.uid}`), { [alice.uid]: 'replaced' }))
    await denied(remove(ref(carol.database, `${channel}/${bob.uid}`)))
    await remove(outbox)
    await set(outbox, 'again')
    await remove(ref(bob.database, `${channel}/${bob.uid}`))
    assert.equal((await get(ref(bob.database, `${channel}/${bob.uid}`))).exists(), false)
  })

  it('rejects incomplete game locations and unknown status fields', async () => {
    const target = ref(clients.alice.database, `status/${clients.alice.uid}/sessions/security`)
    await denied(set(target, { location: { area: 'game' }, lastSeen: Date.now() }))
    await denied(set(target, { location: { area: 'lobby' }, lastSeen: Date.now(), admin: true }))
    await set(target, {
      location: { area: 'game', gameId: 'qq-farm', roomId: 'main' },
      lastSeen: Date.now(),
    })
    await remove(target)
  })

  it('accepts only a boolean T3 activity field in the authenticated session', async () => {
    const target = ref(clients.alice.database, `status/${clients.alice.uid}/sessions/t3-activity`)
    await set(target, { location: { area: 'lobby' }, lastSeen: Date.now(), t3Active: true })
    await denied(
      set(target, { location: { area: 'lobby' }, lastSeen: Date.now(), t3Active: 'active' }),
    )
    await denied(
      set(target, {
        location: { area: 'lobby' },
        lastSeen: Date.now(),
        t3Active: { active: true },
      }),
    )
    await denied(
      set(ref(clients.bob.database, `status/${clients.alice.uid}/sessions/t3-activity`), {
        location: { area: 'lobby' },
        lastSeen: Date.now(),
        t3Active: false,
      }),
    )
    await remove(target)
  })

  it('bounds Farm operation presence and rejects unrelated games, forged users and oversized expiry', async () => {
    const target = ref(clients.alice.database, `status/${clients.alice.uid}/sessions/farm-activity`)
    const session = {
      location: {
        area: 'game',
        gameId: 'qq-farm',
        roomId: 'main',
        activity: { action: 'plant', until: Date.now() + 10000 },
      },
      lastSeen: Date.now(),
    }
    await set(target, session)
    assert.equal((await get(target)).val().location.activity.action, 'plant')
    await denied(
      set(target, {
        ...session,
        location: { ...session.location, activity: { action: 'admin', until: Date.now() + 10000 } },
      }),
    )
    await denied(
      set(target, {
        ...session,
        location: { ...session.location, activity: { action: 'water', until: Date.now() + 60000 } },
      }),
    )
    await denied(
      set(target, {
        ...session,
        location: {
          ...session.location,
          activity: { action: 'water', until: Date.now() + 10000, extra: true },
        },
      }),
    )
    await denied(
      set(target, { ...session, location: { ...session.location, gameId: 'other-game' } }),
    )
    await denied(
      set(target, { ...session, location: { area: 'lobby', activity: session.location.activity } }),
    )
    await denied(
      set(ref(clients.bob.database, `status/${clients.alice.uid}/sessions/farm-activity`), session),
    )
    await set(target, {
      ...session,
      location: { ...session.location, activity: { action: 'fish', until: 0 } },
    })
    await remove(target)
  })

  for (const [label, changes] of [
    ['out-of-bounds coordinates', { x: 1e20 }],
    ['negative time', { t: -1 }],
    ['unknown field', { extra: true }],
    ['invalid facing', { f: 'diagonal' }],
  ]) {
    it(`rejects a position with ${label}`, () =>
      denied(set(ref(clients.alice.database, `pos/${clients.alice.uid}`), position(changes))))
  }

  for (const [label, changes] of [
    ['fractional angle', { a: 1.5 }],
    ['negative sequence', { n: -1 }],
    ['fractional sequence', { n: 1.5 }],
    ['unsupported kind', { k: 'laser' }],
    ['skill cast on projectile channel', { k: 'skill', s: 1 }],
  ]) {
    it(`rejects a projectile with ${label}`, () =>
      denied(set(ref(clients.alice.database, `fx/${clients.alice.uid}`), projectile(changes))))
  }

  it('keeps skill casts on /skillFx separate from /fx and validates revision', async () => {
    const { alice, bob } = clients
    const validCast = { k: 'skill', s: 1, x: 14, y: 18, a: 90, t: Date.now(), n: 1 }
    await set(ref(alice.database, `skillFx/${alice.uid}`), validCast)
    assert.equal((await get(ref(bob.database, `skillFx/${alice.uid}`))).val().s, 1)
    await denied(set(ref(bob.database, `skillFx/${alice.uid}`), validCast))
    await denied(set(ref(alice.database, `skillFx/${alice.uid}`), { ...validCast, k: 'fire' }))
    await denied(set(ref(alice.database, `skillFx/${alice.uid}`), { ...validCast, s: 0 }))
    await denied(set(ref(alice.database, `skillFx/${alice.uid}`), { ...validCast, s: 1.5 }))
    await denied(set(ref(alice.database, `skillFx/${alice.uid}`), { ...validCast, extra: 1 }))
    await remove(ref(alice.database, `skillFx/${alice.uid}`))
  })
})

describe('live channel boundaries', () => {
  const room = `room-${runId.slice(0, 12)}`
  const channelPath = (channel, game = 'water-balloon-arena', roomId = room) =>
    `live/${game}/${roomId}/${channel}`
  const nodeOf = (client, channel, owner = client.uid) =>
    ref(client.database, `${channelPath(channel)}/${owner}`)
  const live = (p = '{"kind":"wave"}') => ({ p, t: databaseTimestamp() })
  const seed = async (path, value) => {
    const namespace = `${process.env.GCLOUD_PROJECT ?? 'demo-t3-gather'}-default-rtdb`
    const response = await fetch(
      `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}/${path}.json?ns=${namespace}`,
      { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify(value) },
    )
    assert.equal(response.status, 200, await response.text())
  }
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  it('lets only the owner write a node that allowlisted teammates can read', async () => {
    const { alice, bob, mallory } = clients
    await set(nodeOf(alice, 'owner'), live())
    const seen = (await get(ref(bob.database, channelPath('owner')))).val()
    assert.equal(seen[alice.uid].p, '{"kind":"wave"}')
    await denied(set(nodeOf(bob, 'owner', alice.uid), live()))
    await denied(remove(nodeOf(bob, 'owner', alice.uid)))
    await denied(get(ref(mallory.database, channelPath('owner'))))
    await denied(set(nodeOf(mallory, 'owner'), live()))
    await denied(get(ref(alice.database, 'live')))
    await remove(nodeOf(alice, 'owner'))
    assert.equal((await get(nodeOf(bob, 'owner', alice.uid))).exists(), false)
  })

  it('accepts a payload of 1,024 characters and rejects 1,025 characters', async () => {
    const { alice } = clients
    await set(nodeOf(alice, 'size-max'), live('x'.repeat(1024)))
    await denied(set(nodeOf(alice, 'size-over'), live('x'.repeat(1025))))
    await denied(set(nodeOf(alice, 'size-type'), { p: 42, t: databaseTimestamp() }))
    await denied(set(nodeOf(alice, 'size-extra'), { ...live(), admin: true }))
    await denied(set(nodeOf(alice, 'size-missing'), { p: 'x' }))
  })

  it('requires the server time and rejects a stale or future client time', async () => {
    const { alice } = clients
    await denied(set(nodeOf(alice, 'stale'), { p: 'x', t: Date.now() - 5000 }))
    await denied(set(nodeOf(alice, 'stale'), { p: 'x', t: Date.now() + 5000 }))
    await set(nodeOf(alice, 'stale'), live())
  })

  it('rejects a write less than 100 ms after the stored time and accepts 100 ms', async () => {
    const { alice } = clients
    const path = `${channelPath('interval')}/${alice.uid}`
    await seed(path, { p: 'seed', t: Date.now() + 60_000 })
    await denied(set(nodeOf(alice, 'interval'), live()))
    await seed(path, { p: 'seed', t: Date.now() - 100 })
    await set(nodeOf(alice, 'interval'), live())
    await pause(150)
    await set(nodeOf(alice, 'interval'), live('again'))
    await remove(nodeOf(alice, 'interval'))
  })

  it('rejects invalid game, room, and channel ids', async () => {
    const { alice } = clients
    for (const path of [
      channelPath('emote', 'Water'),
      channelPath('emote', 'water_arena'),
      channelPath('emote', 'water-balloon-arena', 'bad_room'),
      channelPath('emote', 'water-balloon-arena', 'r'.repeat(65)),
      channelPath('Emote'),
      channelPath('1emote'),
      channelPath('e'.repeat(33)),
    ]) {
      await denied(set(ref(alice.database, `${path}/${alice.uid}`), live()))
      await denied(get(ref(alice.database, path)))
    }
    await set(ref(alice.database, `${channelPath('e'.repeat(32))}/${alice.uid}`), live())
  })
})

describe('lobby effect broadcast and quota boundaries', () => {
  it('lets a teammate cast once, lets others read it, and keeps the quota private', async () => {
    const { alice, bob } = clients
    const impactPieces = ['groundCrack', 'slash', 'vortex', 'swirl', 'orb', 'eruption']
    await castEffect(alice, effectSpec({ layers: impactPieces.map((piece) => layer({ piece })) }))
    const pointer = (await get(ref(bob.database, `aifx/${alice.uid}`))).val()
    const body = (await get(ref(bob.database, `aifxBody/${alice.uid}`))).val()
    assert.equal(pointer.spec, undefined)
    assert.equal(body.t, pointer.t)
    assert.equal(body.spec.name, 'Golden Rain')
    assert.deepEqual(
      body.spec.layers.map((entry) => entry.piece),
      impactPieces,
    )
    await denied(get(ref(bob.database, `aifxQuota/${alice.uid}`)))
    assert.equal((await get(ref(alice.database, `aifxQuota/${alice.uid}`))).val().c, 1)
  })

  it('rejects a second cast inside the 60 second window and quota deletion', async () => {
    const { alice } = clients
    await denied(castEffect(alice, effectSpec(), {}, { c: 2 }))
    await denied(castEffect(alice, effectSpec()))
    await denied(remove(ref(alice.database, `aifxQuota/${alice.uid}`)))
  })

  it('rejects writes for another user and effects without a matching quota write', async () => {
    const { alice, bob } = clients
    await denied(update(ref(bob.database), effectWrite(alice)))
    await denied(update(ref(bob.database), quotaWrite(alice)))
    await denied(update(ref(bob.database), effectWrite(bob)))
    await denied(
      update(ref(bob.database), {
        ...effectWrite(bob, effectSpec(), { t: Date.now() - 5000 }),
        ...quotaWrite(bob),
      }),
    )
  })

  it('rejects a pointer without its body and a body without its pointer', async () => {
    const { bob } = clients
    const write = effectWrite(bob)
    const pointerOnly = { ...write, [`aifxBody/${bob.uid}`]: null }
    const bodyOnly = { ...write, [`aifx/${bob.uid}`]: null }
    await denied(update(ref(bob.database), { ...pointerOnly, ...quotaWrite(bob) }))
    await denied(update(ref(bob.database), { ...bodyOnly, ...quotaWrite(bob) }))
    await denied(castEffect(bob, effectSpec(), { spec: effectSpec() }))
  })

  it('lets the owner clear the pointer and body after playback', async () => {
    const { alice, bob } = clients
    await denied(remove(ref(bob.database, `aifxBody/${alice.uid}`)))
    await update(ref(alice.database), {
      [`aifx/${alice.uid}`]: null,
      [`aifxBody/${alice.uid}`]: null,
    })
    assert.equal((await get(ref(bob.database, `aifx/${alice.uid}`))).exists(), false)
    assert.equal((await get(ref(bob.database, `aifxBody/${alice.uid}`))).exists(), false)
  })

  it('rejects a quota that skips the count, uses the wrong day, or fakes the time', async () => {
    const { bob } = clients
    for (const changes of [{ c: 2 }, { c: 0 }, { c: 21 }, { c: 1.5 }, { d: 1 }, { extra: 1 }])
      await denied(castEffect(bob, effectSpec(), {}, changes))
    await denied(
      update(ref(bob.database), {
        ...effectWrite(bob),
        ...quotaWrite(bob, {}, Date.now() - 120_000),
      }),
    )
  })

  const hostile = [
    ['an extra spec key', effectSpec({ url: 'https://evil.example' })],
    ['a wrong version', effectSpec({ v: 2 })],
    ['a wrong kind', effectSpec({ kind: 'skill' })],
    ['an empty name', effectSpec({ name: '' })],
    ['a 33 character name', effectSpec({ name: 'x'.repeat(33) })],
    ['markup in the name', effectSpec({ name: '<img src=x>' })],
    ['a backslash in the name', effectSpec({ name: 'a\\b' })],
    ['a duration above 10 seconds', effectSpec({ durationMs: 10_001 })],
    ['a fractional duration', effectSpec({ durationMs: 4000.5 })],
    ['a shake above 2', effectSpec({ shake: 3 })],
    [
      'a bad colour',
      effectSpec({
        palette: { primary: 'red', secondary: '#ffffff', glow: '#ffffff', gradient: 'none' },
      }),
    ],
    [
      'an unknown gradient',
      effectSpec({
        palette: { primary: '#ffffff', secondary: '#ffffff', glow: '#ffffff', gradient: 'conic' },
      }),
    ],
    [
      'an extra palette key',
      effectSpec({
        palette: {
          primary: '#ffffff',
          secondary: '#ffffff',
          glow: '#ffffff',
          gradient: 'none',
          src: 'x',
        },
      }),
    ],
    ['no layers', effectSpec({ layers: [] })],
    ['a seventh layer', effectSpec({ layers: Array.from({ length: 7 }, () => layer()) })],
    ['an unknown piece', effectSpec({ layers: [layer({ piece: 'hologram' })] })],
    ['a count of 25', effectSpec({ layers: [layer({ count: 25 })] })],
    ['a count of 0', effectSpec({ layers: [layer({ count: 0 })] })],
    ['a scale of 5', effectSpec({ layers: [layer({ scale: 5 })] })],
    ['a scale of 0', effectSpec({ layers: [layer({ scale: 0 })] })],
    ['a spin of 3', effectSpec({ layers: [layer({ spin: 3 })] })],
    [
      'a layer ending after the effect',
      effectSpec({ durationMs: 1000, layers: [layer({ startMs: 500, durationMs: 800 })] }),
    ],
    ['a layer shorter than 100 ms', effectSpec({ layers: [layer({ durationMs: 99 })] })],
    ['an extra layer key', effectSpec({ layers: [layer({ src: 'https://evil.example/a.png' })] })],
    ['an unknown sprite', effectSpec({ layers: [layer({ sprite: 'custom3' })] })],
    ['a third picture', effectSpec({ pictures: [picture(), picture(), picture()] })],
    ['a picture size of 17', effectSpec({ pictures: [picture({ size: 17 })] })],
    ['a picture size of 7', effectSpec({ pictures: [picture({ size: 7 })] })],
    ['a fractional picture size', effectSpec({ pictures: [picture({ size: 8.5 })] })],
    [
      'a seventh picture colour',
      effectSpec({ pictures: [picture({ colors: Array.from({ length: 7 }, () => '#ffffff') })] }),
    ],
    ['a named picture colour', effectSpec({ pictures: [picture({ colors: ['red'] })] })],
    [
      'a picture row longer than the size',
      effectSpec({ pictures: [picture({ rows: ['111111111', ...picture().rows.slice(1)] })] }),
    ],
    [
      'a picture row with markup',
      effectSpec({ pictures: [picture({ rows: ['<img>...', ...picture().rows.slice(1)] })] }),
    ],
    [
      'a seventeenth picture row',
      effectSpec({
        pictures: [picture({ rows: Array.from({ length: 17 }, () => '11111111') })],
      }),
    ],
    ['an extra picture key', effectSpec({ pictures: [picture({ src: 'https://evil.example' })] })],
    ['a picture without rows', effectSpec({ pictures: [{ size: 8, colors: ['#ffffff'] }] })],
  ]
  for (const [label, spec] of hostile)
    it(`rejects ${label}`, () => denied(castEffect(clients.bob, spec)))

  it('rejects out-of-range or extra effect fields', async () => {
    const { bob } = clients
    await denied(castEffect(bob, effectSpec(), { x: 1e20 }))
    await denied(castEffect(bob, effectSpec(), { y: -1 }))
    await denied(castEffect(bob, effectSpec(), { extra: true }))
  })

  it('accepts a maximum-size valid effect for a fresh user', async () => {
    const { bob } = clients
    const spec = effectSpec({
      name: 'x'.repeat(32),
      durationMs: 10_000,
      shake: 2,
      flash: 2,
      layers: Array.from({ length: 6 }, () =>
        layer({ scale: 4, count: 24, spin: -2, startMs: 9900, durationMs: 100 }),
      ),
    })
    await castEffect(bob, spec)
  })

  it('accepts an effect with two drawn pictures and lets teammates read them', async () => {
    const { carol, alice } = clients
    const largest = picture({
      size: 16,
      colors: Array.from({ length: 6 }, () => '#abcdef'),
      rows: Array.from({ length: 16 }, () => '123456.123456.12'),
    })
    await castEffect(
      carol,
      effectSpec({
        layers: [layer({ piece: 'rain', sprite: 'custom1' }), layer({ sprite: 'custom2' })],
        pictures: [picture(), largest],
      }),
    )
    const body = (await get(ref(alice.database, `aifxBody/${carol.uid}`))).val()
    assert.deepEqual(body.spec.pictures, [picture(), largest])
    assert.equal(body.spec.layers[0].sprite, 'custom1')
  })
})

describe('skill document boundaries', () => {
  const base = skillSpec()
  const hostile = [
    ['an extra spec key', skillSpec({ cheat: true })],
    [
      'a missing spec key',
      Object.fromEntries(Object.entries(base).filter(([key]) => key !== 'flavor')),
    ],
    ['a wrong kind', skillSpec({ kind: 'effect' })],
    ['markup in the name', skillSpec({ name: '<b>x</b>' })],
    ['a 33 character name', skillSpec({ name: 'x'.repeat(33) })],
    ['a 121 character flavour', skillSpec({ flavor: 'x'.repeat(121) })],
    ['an unknown element', skillSpec({ element: 'void' })],
    ['an unknown delivery', skillSpec({ delivery: 'teleport' })],
    ['damage 31', skillSpec({ damage: 31, cooldownMs: 20_000 })],
    ['damage times hits above 60', skillSpec({ damage: 13, hits: 5, cooldownMs: 20_000 })],
    [
      'power above 120',
      skillSpec({
        skillKind: 'debuff',
        damage: 30,
        hits: 2,
        shape: 'circle',
        radiusTiles: 3,
        cooldownMs: 20_000,
        status: { type: 'slow', magnitude: 40, durationMs: 3000 },
      }),
    ],
    [
      'power above the cooldown budget',
      skillSpec({ damage: 30, hits: 2, shape: 'cone', cooldownMs: 4000 }),
    ],
    ['a cooldown of 3999 ms', skillSpec({ cooldownMs: 3999 })],
    [
      'a negative status magnitude',
      skillSpec({
        skillKind: 'debuff',
        status: { type: 'slow', magnitude: -1, durationMs: 1000 },
      }),
    ],
    [
      'a negative status duration',
      skillSpec({ status: { type: 'knockback', magnitude: 2, durationMs: -100 } }),
    ],
    ['a cooldown of 20001 ms', skillSpec({ cooldownMs: 20_001 })],
    ['zero hits', skillSpec({ hits: 0 })],
    ['six hits', skillSpec({ hits: 6 })],
    ['a fractional damage', skillSpec({ damage: 12.5 })],
    ['a range of 9', skillSpec({ rangeTiles: 9 })],
    ['a range of 0 for a line', skillSpec({ rangeTiles: 0 })],
    ['a radius on a line', skillSpec({ radiusTiles: 1 })],
    ['a cast time of 1501 ms', skillSpec({ castMs: 1501 })],
    ['a tick of 199 ms', skillSpec({ tickMs: 199 })],
    ['a self attack', skillSpec({ shape: 'self', rangeTiles: 0 })],
    [
      'a defence with damage',
      skillSpec({
        skillKind: 'defence',
        shape: 'self',
        rangeTiles: 0,
        damage: 5,
        status: { type: 'shield', magnitude: 10, durationMs: 2000 },
      }),
    ],
    [
      'a defence that is not self',
      skillSpec({
        skillKind: 'defence',
        damage: 0,
        status: { type: 'shield', magnitude: 10, durationMs: 2000 },
      }),
    ],
    [
      'a haste status on an attack',
      skillSpec({ status: { type: 'haste', magnitude: 10, durationMs: 2000 } }),
    ],
    [
      'a freeze above 1.5 s',
      skillSpec({
        skillKind: 'debuff',
        status: { type: 'freeze', magnitude: 0, durationMs: 1600 },
      }),
    ],
    [
      'a slow above 40 percent',
      skillSpec({ skillKind: 'debuff', status: { type: 'slow', magnitude: 41, durationMs: 2000 } }),
    ],
    [
      'a status duration that is not a multiple of 100',
      skillSpec({
        skillKind: 'debuff',
        status: { type: 'silence', magnitude: 0, durationMs: 1550 },
      }),
    ],
    [
      'a status with an extra key',
      skillSpec({ status: { type: 'none', magnitude: 0, durationMs: 0, x: 1 } }),
    ],
    ['an unknown stacking mode', skillSpec({ stacking: 'stack' })],
    [
      'a bad colour',
      skillSpec({
        palette: { primary: 'red', secondary: '#ffffff', glow: '#ffffff', gradient: 'none' },
      }),
    ],
    [
      'phases stored as an object',
      { ...skillSpec(), phases: { windup: [layer()], impact: [], linger: [] } },
    ],
    ['phases longer than 2400 characters', skillSpec({ phases: 'x'.repeat(2401) })],
    ['pictures longer than 900 characters', skillSpec({ pictures: 'x'.repeat(901) })],
    ['pictures stored as a list', skillSpec({ pictures: [picture()] })],
  ]
  for (const [label, spec] of hostile)
    it(`rejects ${label}`, () => denied(writeSkill(clients.corporate, spec)))

  it('rejects a revision other than 1 on create and a backdated generatedAt', async () => {
    await denied(writeSkill(clients.corporate, skillSpec(), { revision: 2 }))
    await denied(
      writeSkill(clients.corporate, skillSpec(), { generatedAt: Date.now() - 3_600_000 }),
    )
    await denied(writeSkill(clients.corporate, skillSpec(), { extra: 1 }))
  })

  it('rejects a write to another user and a signed-out write', async () => {
    await denied(
      setDoc(skillRef(clients.alice, clients.carol.uid), {
        revision: 1,
        generatedAt: serverTimestamp(),
        spec: skillSpec(),
      }),
    )
    await denied(
      setDoc(skillRef(clients['signed-out'], clients.alice.uid), {
        revision: 1,
        generatedAt: serverTimestamp(),
        spec: skillSpec(),
      }),
    )
  })

  it('lets a user save a valid skill, lets teammates read it, then blocks a second save and delete inside 10 minutes', async () => {
    await writeSkill(clients.carol)
    const seen = await getDoc(skillRef(clients.bob, clients.carol.uid))
    assert.equal(seen.data().spec.name, 'Ember Lance')
    assert.equal(seen.data().revision, 1)
    await denied(
      setDoc(skillRef(clients.carol), {
        revision: 2,
        generatedAt: serverTimestamp(),
        spec: skillSpec({ name: 'Second Try' }),
      }),
    )
    await denied(deleteDoc(skillRef(clients.carol)))
  })

  const TEN_MINUTES = 600_000

  it('lets a second save through once ten minutes have passed and then blocks the next one', async () => {
    await writeSkill(clients.bob)
    await backdateSkill(clients.bob, TEN_MINUTES + 2000)
    await saveAgain(clients.bob, 'Second Skill')
    const seen = await getDoc(skillRef(clients.bob))
    assert.equal(seen.data().spec.name, 'Second Skill')
    assert.equal(seen.data().revision, 2)
    await denied(
      setDoc(skillRef(clients.bob), {
        revision: 3,
        generatedAt: serverTimestamp(),
        spec: skillSpec({ name: 'Third' }),
      }),
    )
  })

  it('blocks a second save that is a few seconds short of ten minutes', async () => {
    await writeSkill(clients.corporate)
    await backdateSkill(clients.corporate, TEN_MINUTES - 5000)
    await denied(saveAgain(clients.corporate, 'Too Early'))
    const seen = await getDoc(skillRef(clients.corporate))
    assert.equal(seen.data().revision, 1)
    assert.equal(seen.data().spec.name, 'Ember Lance')
  })

  it('accepts a maximum-power skill that satisfies the budget exactly', async () => {
    await writeSkill(
      clients['exact-email'],
      skillSpec({
        damage: 30,
        hits: 2,
        shape: 'circle',
        radiusTiles: 2,
        rangeTiles: 8,
        cooldownMs: 11_250,
        status: { type: 'none', magnitude: 0, durationMs: 0 },
      }),
    )
  })

  it('accepts a seven-layer skill with the costliest status, shape and layer values', async () => {
    const widest = layer({
      piece: 'magicCircle',
      depth: 'overhead',
      motion: 'spiral',
      motif: 'snowflakes',
      sprite: 'snowflake',
      color: 'secondary',
      blend: 'normal',
      scale: 3.75,
      count: 24,
      startMs: 1900,
      durationMs: 1100,
      spin: -1.75,
    })
    await writeSkill(
      clients.dave,
      skillSpec({
        shape: 'circle',
        radiusTiles: 3,
        status: { type: 'none', magnitude: 0, durationMs: 0 },
        cooldownMs: 20_000,
        phases: {
          windup: [widest, widest, widest],
          impact: [widest, widest, widest],
          linger: [widest],
        },
      }),
      { revision: 1 },
    )
  })

  it('rejects a skill one millisecond under the cooldown budget', async () => {
    await denied(
      writeSkill(
        clients.alice,
        skillSpec({
          damage: 30,
          hits: 2,
          shape: 'circle',
          radiusTiles: 2,
          cooldownMs: 11_249,
          status: { type: 'none', magnitude: 0, durationMs: 0 },
        }),
      ),
    )
  })

  it('rejects a status that lasts longer than half the cooldown and accepts it at half', async () => {
    const uptime = (cooldownMs) =>
      skillSpec({
        skillKind: 'debuff',
        cooldownMs,
        status: { type: 'slow', magnitude: 10, durationMs: 3000 },
      })
    await denied(writeSkill(clients.alice, uptime(5999)))
    await writeSkill(clients.alice, uptime(6000))
  })

  it('accepts a resaved skill that carries drawn pictures', async () => {
    const { dave } = clients
    await backdateSkill(dave, TEN_MINUTES + 2000)
    const pictures = JSON.stringify([picture(), picture({ colors: ['#000000'] })])
    await setDoc(skillRef(dave), {
      revision: 2,
      generatedAt: serverTimestamp(),
      spec: skillSpec({ name: 'Coffee Lob', pictures }),
    })
    const seen = await getDoc(skillRef(clients.alice, dave.uid))
    assert.equal(seen.data().spec.pictures, pictures)
  })
})

describe('office workspace RTDB security boundaries', () => {
  it('blocks non-allowlisted accounts from reading or writing office nodes', async () => {
    const now = Date.now()
    await denied(get(ref(clients.mallory.database, 'office')))
    await denied(
      set(ref(clients.mallory.database, `office/deskSigns/${clients.mallory.uid}`), {
        presetId: 'coffee',
        updatedAt: now,
      }),
    )
  })

  it('validates foot voting polls and rejects impersonation or oversized durations', async () => {
    const now = Date.now()
    const pollRef = ref(clients.alice.database, 'office/poll')
    await set(pollRef, {
      id: 'poll-1',
      question: 'Lunch today?',
      optionA: 'Pizza',
      optionB: 'Sushi',
      creatorUid: clients.alice.uid,
      startedAt: now,
      endsAt: now + 60_000,
    })
    assert.equal((await get(ref(clients.bob.database, 'office/poll'))).val().optionA, 'Pizza')
    await denied(
      set(ref(clients.bob.database, 'office/poll'), {
        id: 'poll-2',
        question: 'Forged?',
        optionA: 'A',
        optionB: 'B',
        creatorUid: clients.alice.uid,
        startedAt: now,
        endsAt: now + 60_000,
      }),
    )
    await denied(
      set(pollRef, {
        id: 'poll-3',
        question: 'Too long?',
        optionA: 'A',
        optionB: 'B',
        creatorUid: clients.alice.uid,
        startedAt: now,
        endsAt: now + 900_000,
      }),
    )
    await remove(pollRef)
  })

  it('enforces OpenRice and Google Maps HTTPS allowlists on lunchPlaces and roulette', async () => {
    const now = Date.now()
    const placeRef = ref(clients.alice.database, 'office/lunchPlaces/ramen-1')
    await set(placeRef, {
      id: 'ramen-1',
      name: 'Ichiran',
      category: 'noodles',
      openRiceUrl: 'https://www.openrice.com/en/hongkong/r-ichiran-r12345',
      mapsUrl: 'https://maps.app.goo.gl/abc123',
      addedBy: clients.alice.uid,
      updatedAt: now,
    })
    await denied(
      set(ref(clients.alice.database, 'office/lunchPlaces/bad-1'), {
        id: 'bad-1',
        name: 'Bad Link',
        category: 'other',
        openRiceUrl: 'https://evil.example/phish',
        addedBy: clients.alice.uid,
        updatedAt: now,
      }),
    )
    await denied(
      set(ref(clients.alice.database, 'office/lunchPlaces/bad-2'), {
        id: 'bad-2',
        name: 'HTTP Link',
        category: 'other',
        mapsUrl: 'http://maps.google.com/maps?q=ramen',
        addedBy: clients.alice.uid,
        updatedAt: now,
      }),
    )
    await denied(
      set(ref(clients.bob.database, 'office/lunchPlaces/forged-1'), {
        id: 'forged-1',
        name: 'Forged',
        category: 'rice',
        addedBy: clients.alice.uid,
        updatedAt: now,
      }),
    )
    const rouletteRef = ref(clients.alice.database, 'office/roulette')
    await set(rouletteRef, {
      spinId: 'spin-1',
      mode: 'lunch',
      seed: 12345,
      items: [
        { id: 'a', label: 'Ichiran', mapsUrl: 'https://www.google.com/maps/place/Ichiran' },
        { id: 'b', label: 'Dim Sum' },
      ],
      winnerIndex: 0,
      spinnerUid: clients.alice.uid,
      startedAt: now,
    })
    await denied(
      set(rouletteRef, {
        spinId: 'spin-bad',
        mode: 'lunch',
        seed: 123,
        items: [{ id: 'only-one', label: 'Alone' }],
        winnerIndex: 0,
        spinnerUid: clients.alice.uid,
        startedAt: now,
      }),
    )
    await remove(placeRef)
    await remove(rouletteRef)
  })

  it('enforces Ship-It Bell cooldown, own clap counters, pomodoro seats, desk signs, and non-self kudos', async () => {
    const now = Date.now()
    await set(ref(clients.alice.database, 'office/bell'), {
      id: 'bell-1',
      ringerUid: clients.alice.uid,
      message: 'Shipped v2!',
      rungAt: now,
    })
    await denied(
      set(ref(clients.bob.database, 'office/bell'), {
        id: 'bell-2',
        ringerUid: clients.bob.uid,
        message: 'Too soon!',
        rungAt: now + 1000,
      }),
    )
    const clapRef = ref(clients.bob.database, `office/bellClaps/${clients.bob.uid}`)
    await set(clapRef, { bellId: 'bell-1', count: 3, updatedAt: now })
    await denied(
      set(ref(clients.bob.database, `office/bellClaps/${clients.alice.uid}`), {
        bellId: 'bell-1',
        count: 1,
        updatedAt: now,
      }),
    )
    await remove(clapRef)

    const pomoRef = ref(clients.alice.database, 'office/pomodoro')
    await set(pomoRef, {
      status: 'focus',
      durationMs: 1_500_000,
      startedAt: now,
      endsAt: now + 1_500_000,
      starterUid: clients.alice.uid,
      completedCount: 1,
    })
    const seatRef = ref(clients.alice.database, `office/pomodoroSeats/${clients.alice.uid}`)
    await set(seatRef, { seatIndex: 2, joinedAt: now })
    await denied(set(seatRef, { seatIndex: 6, joinedAt: now }))
    await denied(
      set(ref(clients.bob.database, `office/pomodoroSeats/${clients.alice.uid}`), {
        seatIndex: 0,
        joinedAt: now,
      }),
    )
    await remove(seatRef)
    await remove(pomoRef)

    const signRef = ref(clients.alice.database, `office/deskSigns/${clients.alice.uid}`)
    await set(signRef, { presetId: 'pr-review', label: 'Need review', updatedAt: now })
    await denied(set(signRef, { presetId: 'unknown', updatedAt: now }))
    await denied(
      set(ref(clients.bob.database, `office/deskSigns/${clients.alice.uid}`), {
        presetId: 'coffee',
        updatedAt: now,
      }),
    )
    await remove(signRef)

    const kudosRef = ref(clients.alice.database, 'office/kudos/kudos-1')
    await set(kudosRef, {
      id: 'kudos-1',
      fromUid: clients.alice.uid,
      toUid: clients.bob.uid,
      badge: 'firefighter',
      message: 'Saved production!',
      createdAt: now,
    })
    await denied(
      set(ref(clients.alice.database, 'office/kudos/kudos-self'), {
        id: 'kudos-self',
        fromUid: clients.alice.uid,
        toUid: clients.alice.uid,
        badge: 'coffee',
        message: 'Great job me!',
        createdAt: now,
      }),
    )
    await denied(
      set(ref(clients.bob.database, 'office/kudos/kudos-forged'), {
        id: 'kudos-forged',
        fromUid: clients.alice.uid,
        toUid: clients.carol.uid,
        badge: 'clutch',
        message: 'Forged sender',
        createdAt: now,
      }),
    )
    await remove(kudosRef)
  })
})
