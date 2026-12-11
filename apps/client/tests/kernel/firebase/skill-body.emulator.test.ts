import { GoogleAuthProvider, signInWithCredential, type OAuthCredential } from 'firebase/auth'
import { get, goOffline, goOnline, ref, set, type Database } from 'firebase/database'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import type { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import { SkillChannel } from '@/kernel/firebase/skill-channel.service.ts'
import { SharedFeedRegistry } from '@/kernel/host/feed.registry.ts'
import { SKILL_TRANSFER } from '@/shared/lobby/skill/skill.constants.ts'
import { skillParts } from '@/shared/lobby/skill/skill-spec.dto.ts'
import { skillOf } from '@tests/shared/lobby/skill/skill.fixture.ts'
import { createTestClient } from './emulator.helper.ts'

interface Peer {
  client: FirebaseClient
  database: Database
  uid: string
  credential: OAuthCredential
}

const openPeer = async (reuse?: OAuthCredential): Promise<Peer> => {
  const client = createTestClient('skill-bodies')
  const id = crypto.randomUUID()
  const credential =
    reuse ??
    GoogleAuthProvider.credential(
      JSON.stringify({
        sub: id,
        email: `skill-${id}@team.example.com`,
        email_verified: true,
      }),
    )
  const uid = (await signInWithCredential(client.auth, credential)).user.uid
  return { client, uid, credential, database: (await client.connectData()).database }
}

let alice: Peer
let bob: Peer
let channel: SkillChannel
let now: number
const parts = skillParts(skillOf())
const cast = (revision = 1) => ({
  x: 15,
  y: 18,
  a: 0,
  s: revision,
  cooldownMs: 4000,
  ...parts,
})

beforeEach(async () => {
  ;[alice, bob] = await Promise.all([openPeer(), openPeer()])
  now = Date.now()
  channel = new SkillChannel(alice.database, alice.uid, () => now, new SharedFeedRegistry())
  await channel.registerDisconnect()
})

afterEach(async () => {
  goOnline(alice.database)
  await channel.leave()
  await Promise.all([alice.client.dispose(), bob.client.dispose()])
})

describe('bounded skill bodies without Firestore', () => {
  test('closing another tab cannot invalidate a cached publication for the same account', async () => {
    const other = await openPeer(alice.credential)
    const tab = new SkillChannel(other.database, other.uid, () => now, new SharedFeedRegistry())
    const reader = new SkillChannel(bob.database, bob.uid, () => now, new SharedFeedRegistry())
    try {
      expect(other.uid).toBe(alice.uid)
      await tab.registerDisconnect()
      expect(channel.cast(cast())).toBe(true)
      expect(await reader.read(alice.uid, 1, 'effect')).toEqual(parts.effect)
      expect(tab.cast(cast())).toBe(true)
      expect(await reader.read(alice.uid, 1, 'visual')).toEqual(parts.visual)
      goOffline(other.database)
      await expect
        .poll(async () => (await get(ref(bob.database, `skillFx/${alice.uid}`))).exists())
        .toBe(false)
      now += 4000
      expect(channel.cast(cast())).toBe(true)
      expect(await reader.read(alice.uid, 1, 'effect')).toEqual(parts.effect)
      expect(await reader.read(alice.uid, 1, 'visual')).toEqual(parts.visual)
    } finally {
      goOnline(other.database)
      await tab.leave()
      await other.client.dispose()
    }
  })

  test('casts publish a small pointer and independently readable effect and visual', async () => {
    expect(channel.cast(cast())).toBe(true)
    const pointerRef = ref(bob.database, `skillFx/${alice.uid}`)
    await expect.poll(async () => (await get(pointerRef)).exists()).toBe(true)
    const pointer = await get(pointerRef)
    expect(pointer.val()).toEqual({ k: 'skill', s: 1, x: 15, y: 18, a: 0, t: now, n: 1 })
    expect(await channel.read(alice.uid, 1, 'effect')).toEqual(parts.effect)
    expect(await channel.read(alice.uid, 1, 'visual')).toEqual(parts.visual)
    expect(await channel.read(alice.uid, 2, 'effect')).toBeNull()
    expect(await channel.read('missing-user', 1, 'effect')).toBeNull()
  })

  test.each(['skillEffects', 'skillVisuals'])(
    'denies broad reads and other-owner writes at %s',
    async (path) => {
      await expect(get(ref(bob.database, path))).rejects.toThrow(/permission[ _]denied/i)
      await expect(
        set(ref(bob.database, `${path}/${alice.uid}`), { s: 1, spec: '{}' }),
      ).rejects.toThrow(/permission_denied/i)
    },
  )

  test.each([
    ['skillEffects', 'x'.repeat(SKILL_TRANSFER.effectJsonMax + 1)],
    ['skillVisuals', 'x'.repeat(SKILL_TRANSFER.visualJsonMax + 1)],
    ['skillEffects', { nested: 'not a string' }],
    ['skillVisuals', true],
    ['skillEffects', ''],
  ])('rejects invalid body data at %s', async (path, spec) => {
    expect(channel.cast(cast())).toBe(true)
    await channel.read(alice.uid, 1, 'effect')
    await expect(set(ref(alice.database, `${path}/${alice.uid}`), { s: 1, spec })).rejects.toThrow(
      /permission_denied/i,
    )
  })

  test('rejects mismatched revisions and unknown fields', async () => {
    channel.cast(cast())
    await channel.read(alice.uid, 1, 'effect')
    await expect(
      set(ref(alice.database, `skillEffects/${alice.uid}`), { s: 2, spec: '{}' }),
    ).rejects.toThrow(/permission_denied/i)
    await expect(
      set(ref(alice.database, `skillEffects/${alice.uid}`), { s: 1, spec: '{}', extra: true }),
    ).rejects.toThrow(/permission_denied/i)
  })

  test.each([
    { damage: 31 },
    { damage: -1 },
    { damage: 30, hits: 5 },
    { damage: 30, hits: 2, cooldownMs: 4000 },
    { hits: 0 },
    { cooldownMs: 3999 },
    { rangeTiles: 9 },
    { name: 'unsafe\\name' },
    { name: '<unsafe>' },
    { flavor: 'unsafe\\flavor' },
    { skillKind: 'buff', damage: 12 },
    { status: { type: 'freeze', magnitude: 0, durationMs: 1000 } },
    { extra: true },
  ])('rules reject an invalid combat effect %j', async (change) => {
    channel.cast(cast())
    await channel.read(alice.uid, 1, 'effect')
    await expect(
      set(ref(alice.database, `skillEffects/${alice.uid}`), {
        s: 1,
        spec: { ...parts.effect, ...change },
      }),
    ).rejects.toThrow(/permission_denied/i)
  })

  test('a repeated cast reuses bodies and a new revision replaces them atomically', async () => {
    channel.cast(cast())
    expect(await channel.read(alice.uid, 1, 'effect')).toEqual(parts.effect)
    const original = (await get(ref(bob.database, `skillVisuals/${alice.uid}`))).val() as unknown
    now += 4000
    expect(channel.cast(cast())).toBe(true)
    expect((await get(ref(bob.database, `skillVisuals/${alice.uid}`))).val()).toEqual(original)
    now += 4000
    expect(channel.cast(cast(2))).toBe(true)
    expect(await channel.read(alice.uid, 2, 'effect')).toEqual(parts.effect)
    expect(await channel.read(alice.uid, 1, 'effect')).toBeNull()
    expect(await channel.read(alice.uid, 2, 'visual')).toEqual(parts.visual)
  })

  test('disconnect clears the cast pointer while shared caches survive reconnect', async () => {
    channel.cast(cast())
    await channel.read(alice.uid, 1, 'effect')
    goOffline(alice.database)
    await expect
      .poll(async () => (await get(ref(bob.database, `skillFx/${alice.uid}`))).exists())
      .toBe(false)
    expect((await get(ref(bob.database, `skillEffects/${alice.uid}`))).exists()).toBe(true)
    expect((await get(ref(bob.database, `skillVisuals/${alice.uid}`))).exists()).toBe(true)
    goOnline(alice.database)
    await channel.registerDisconnect()
    now += 4000
    expect(channel.cast(cast())).toBe(true)
    expect(await channel.read(alice.uid, 1, 'visual')).toEqual(parts.visual)
  })

  test('malformed visuals return null and leave preserves only the bounded cache pair', async () => {
    channel.cast(cast())
    await channel.read(alice.uid, 1, 'effect')
    await set(ref(alice.database, `skillVisuals/${alice.uid}`), { s: 1, spec: 'invalid json' })
    expect(await channel.read(alice.uid, 1, 'visual')).toBeNull()
    await channel.leave()
    expect((await get(ref(bob.database, `skillFx/${alice.uid}`))).exists()).toBe(false)
    expect((await get(ref(bob.database, `skillEffects/${alice.uid}`))).exists()).toBe(true)
    expect((await get(ref(bob.database, `skillVisuals/${alice.uid}`))).exists()).toBe(true)
  })
})
