import { GoogleAuthProvider, signInWithCredential } from 'firebase/auth'
import {
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromServer,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { PersonalAppearanceAdapter } from '@/kernel/firebase/personal-appearance.adapter.ts'
import { DeviceContentStore } from '@/kernel/host/content-store.service.ts'
import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import { createTestClient } from './emulator.helper.ts'

const clients = [createTestClient('publish-alice'), createTestClient('publish-bob')]
let aliceUid = ''
let bobUid = ''
let alice: PersonalAppearanceAdapter
let bob: PersonalAppearanceAdapter
let aliceDb: Awaited<ReturnType<(typeof clients)[number]['connectData']>>['firestore']
let bobDb: typeof aliceDb

beforeAll(async () => {
  const testId = crypto.randomUUID().slice(0, 8)
  const signIn = async (index: number, name: string): Promise<string> => {
    const email = `publish-${name}-${testId}@team.example.com`
    const credential = GoogleAuthProvider.credential(
      JSON.stringify({ sub: `publish-${name}-${testId}`, email, email_verified: true }),
    )
    return (await signInWithCredential(clients[index].auth, credential)).user.uid
  }
  aliceUid = await signIn(0, 'alice')
  bobUid = await signIn(1, 'bob')
  aliceDb = (await clients[0].connectData()).firestore
  alice = new PersonalAppearanceAdapter(
    aliceDb,
    aliceUid,
    new DeviceContentStore({ channel: null }),
  )
  bobDb = (await clients[1].connectData()).firestore
  bob = new PersonalAppearanceAdapter(bobDb, bobUid, new DeviceContentStore({ channel: null }))
  await setDoc(doc(aliceDb, 'members', aliceUid), {
    displayName: 'Alice',
    avatar: { presetId: 'avatar-1' },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
})

afterAll(async () => {
  await Promise.all(clients.map((client) => client.dispose()))
})

describe('personal appearance publication', () => {
  test('uploads verified PNGs, switches the member reference, and supports another reader', async () => {
    const encoded =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWL6n8bwHwAAAP//t07F4gAAAAZJREFUAwAGPAJnX5i+PwAAAABJRU5ErkJggg=='
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))
    const buffer = new ArrayBuffer(bytes.byteLength)
    new Uint8Array(buffer).set(bytes)
    const blob = new Blob([buffer], { type: 'image/png' })
    const sha256 = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)),
      (byte) => byte.toString(16).padStart(2, '0'),
    ).join('')
    const frame = {
      payloadId: 'base',
      cropRect: { x: 0, y: 0, w: 1, h: 1 },
      sourceSize: { w: 1, h: 1 },
      sourceOffset: { x: 0, y: 0 },
      footAnchor: { x: 0, y: 1 },
      durationMs: 200,
    }
    const directions = (): AppearanceManifest['clips'][string] => ({
      up: { loop: true, base: [frame] },
      down: { loop: true, base: [frame] },
      right: { loop: true, base: [frame] },
      left: { mirrorOf: 'right' },
    })
    const manifest: AppearanceManifest = {
      schemaVersion: 1,
      source: 'official',
      packageId: 'test-personal',
      versionId: 'v1',
      style: 'pixel',
      renderer: 'sprite',
      canvasSize: { w: 1, h: 1 },
      displayHeightTiles: 1,
      thumbnailId: 'thumbnail',
      payloads: [
        {
          id: 'base',
          layer: 'base',
          assetKey: 'test-base',
          mime: 'image/png',
          byteLength: blob.size,
          width: 1,
          height: 1,
          sha256,
        },
        {
          id: 'thumbnail',
          layer: 'thumbnail',
          assetKey: 'test-thumbnail',
          mime: 'image/png',
          byteLength: blob.size,
          width: 1,
          height: 1,
          sha256,
        },
      ],
      clips: { idle: directions(), walk: directions() },
    }
    const ref = await alice.publish(manifest, [
      { id: 'base', blob },
      { id: 'thumbnail', blob },
    ])
    expect(ref.source).toBe('personal')
    expect(await alice.active()).toMatchObject({ ref, manifest: { packageId: 'test-personal' } })
    expect(
      (await getDocFromServer(doc(aliceDb, 'members', aliceUid))).data()?.appearanceRef,
    ).toEqual(ref)
    const receivedManifest = await bob.manifest(ref)
    expect(receivedManifest?.source).toBe('personal')
    expect(receivedManifest?.ownerUid).toBe(aliceUid)
    const thumbnail = await bob.payload(ref, 'thumbnail')
    expect(thumbnail?.size).toBe(blob.size)
    await disableNetwork(bobDb)
    try {
      expect(await bob.manifest(ref)).toEqual(receivedManifest)
      expect((await bob.payload(ref, 'thumbnail'))?.size).toBe(blob.size)
    } finally {
      await enableNetwork(bobDb)
    }
    await bob.clear()
    expect(await bob.payload(ref, 'thumbnail')).toBeNull()

    const index = doc(aliceDb, 'personalAppearances', aliceUid)
    const indexData = (await getDocFromServer(index)).data()
    expect(indexData?.activeSlot).toBe('s0')
    const pending = writeBatch(aliceDb)
    pending.update(index, {
      activeSlot: 's0',
      previousSlot: null,
      candidateSlot: 's1',
      revision: Number(indexData?.revision) + 1,
    })
    pending.set(doc(aliceDb, index.path, 'versions', 's1'), {
      packageId: 'second-upload',
      versionId: 'v1',
      ownerUid: aliceUid,
      state: 'candidate',
      payloadCount: 0,
      totalBytes: 0,
      changedPayloadId: '',
    })
    await pending.commit()
    await expect(
      alice.publish({ ...manifest, versionId: 'v2' }, [
        { id: 'base', blob },
        { id: 'thumbnail', blob },
      ]),
    ).rejects.toThrow('already being uploaded')
    expect((await getDocFromServer(index)).data()?.candidateSlot).toBe('s1')
    expect(
      (await getDocFromServer(doc(aliceDb, 'members', aliceUid))).data()?.appearanceRef,
    ).toEqual(ref)

    const bobIndex = doc(bobDb, 'personalAppearances', bobUid)
    await expect(
      bob.publish(manifest, [
        { id: 'base', blob },
        { id: 'thumbnail', blob },
      ]),
    ).rejects.toThrow('changed before activation')
    expect((await getDocFromServer(bobIndex)).data()?.candidateSlot).toBeNull()
    expect((await getDocFromServer(doc(bobDb, bobIndex.path, 'versions', 's0'))).exists()).toBe(
      false,
    )
    await setDoc(doc(bobDb, 'members', bobUid), {
      displayName: 'Bob',
      avatar: { presetId: 'avatar-1' },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
    await expect(
      bob.publish(manifest, [
        { id: 'base', blob },
        { id: 'thumbnail', blob },
      ]),
    ).resolves.toMatchObject({ source: 'personal', ownerUid: bobUid })

    for (const versionId of ['v2', 'v3']) {
      await bob.publish({ ...manifest, versionId }, [
        { id: 'base', blob },
        { id: 'thumbnail', blob },
      ])
      const saved = (await getDocFromServer(bobIndex)).data()
      expect(saved?.candidateSlot).toBeNull()
      expect(saved?.activeSlot).not.toBe(saved?.previousSlot)
      const slots = await Promise.all(
        ['s0', 's1', 's2'].map((slot) =>
          getDocFromServer(doc(bobDb, bobIndex.path, 'versions', slot)),
        ),
      )
      expect(slots.filter((slot) => slot.exists())).toHaveLength(2)
      expect(slots.filter((slot) => slot.data()?.state === 'ready')).toHaveLength(2)
      expect(slots.filter((slot) => slot.exists()).map((slot) => slot.data()?.versionId)).toEqual(
        expect.arrayContaining(versionId === 'v2' ? ['v1', 'v2'] : ['v2', 'v3']),
      )
    }
  })
})
