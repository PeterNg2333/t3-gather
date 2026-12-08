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
  get,
  ref,
  remove,
  set,
  update,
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

describe('lobby effect broadcast and quota boundaries', () => {
  it('lets a teammate cast once, lets others read it, and keeps the quota private', async () => {
    const { alice, bob } = clients
    await castEffect(alice, effectSpec())
    const seen = await get(ref(bob.database, `aifx/${alice.uid}`))
    assert.equal(seen.val().spec.name, 'Golden Rain')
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
    ['an unknown piece', effectSpec({ layers: [layer({ piece: 'meteor' })] })],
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
    ['no layers at all', skillSpec({ phases: { windup: [], impact: [], linger: [] } })],
    [
      'a fourth layer in one phase',
      skillSpec({
        phases: { windup: [layer(), layer(), layer(), layer()], impact: [], linger: [] },
      }),
    ],
    [
      'eight layers in total',
      skillSpec({
        phases: {
          windup: [layer(), layer(), layer()],
          impact: [layer(), layer(), layer()],
          linger: [layer(), layer()],
        },
      }),
    ],
    [
      'a layer ending after 3000 ms',
      skillSpec({
        phases: { windup: [layer({ startMs: 2500, durationMs: 600 })], impact: [], linger: [] },
      }),
    ],
    [
      'an unknown piece',
      skillSpec({ phases: { windup: [layer({ piece: 'meteor' })], impact: [], linger: [] } }),
    ],
    [
      'an extra phase',
      skillSpec({ phases: { windup: [layer()], impact: [], linger: [], other: [] } }),
    ],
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
})
