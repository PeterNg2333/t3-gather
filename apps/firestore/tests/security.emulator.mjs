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
  get,
  ref,
  remove,
  set,
} from './security.fixture.mjs'
import {
  denied,
  memberRef,
  writeProfile,
  conversation,
  send,
  room,
  position,
  projectile,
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
  ]) {
    it(`rejects a profile with ${label}`, () =>
      denied(updateDoc(memberRef(clients.alice), { ...changes, updatedAt: serverTimestamp() })))
  }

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
  ]) {
    it(`rejects a projectile with ${label}`, () =>
      denied(set(ref(clients.alice.database, `fx/${clients.alice.uid}`), projectile(changes))))
  }
})
