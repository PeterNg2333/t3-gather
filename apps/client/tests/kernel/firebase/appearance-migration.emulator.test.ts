import { GoogleAuthProvider, signInWithCredential } from 'firebase/auth'
import { doc, getDocFromServer, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { afterAll, afterEach, describe, expect, test, vi } from 'vitest'
import { PersonalAppearanceAdapter } from '@/kernel/firebase/personal-appearance.adapter.ts'
import { DeviceContentStore } from '@/kernel/host/content-store.service.ts'
import { PersonalAppearanceStorage } from '@/kernel/firebase/personal-appearance-storage.ts'
import { staticAppearancePackage } from '@/shared/assets/static-appearance.helper.ts'
import { createTestClient } from './emulator.helper.ts'

const client = createTestClient('appearance-migration')

afterEach(() => vi.unstubAllGlobals())
afterAll(async () => client.dispose())

describe('original avatar data patch', () => {
  test('writes a real package once and preserves a newer package on retry', async () => {
    const email = `migration-${crypto.randomUUID()}@team.example.com`
    const credential = GoogleAuthProvider.credential(
      JSON.stringify({ sub: email, email, email_verified: true }),
    )
    const uid = (await signInWithCredential(client.auth, credential)).user.uid
    const db = (await client.connectData()).firestore
    const member = doc(db, 'members', uid)
    await setDoc(member, {
      displayName: 'Migration tester',
      avatar: { presetId: 'default', assetId: 'old-image' },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
    const bytes = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWL6n8bwHwAAAP//t07F4gAAAAZJREFUAwAGPAJnX5i+PwAAAABJRU5ErkJggg==',
      ),
      (character) => character.charCodeAt(0),
    )
    const image = new Blob([bytes], { type: 'image/png' })
    const built = await staticAppearancePackage(uid, image)
    const service = new PersonalAppearanceAdapter(
      db,
      uid,
      new DeviceContentStore({ channel: null }),
    )
    const expected = { assetId: 'old-image' }
    const ref = await service.publish(built.manifest, built.payloads, expected)
    expect(ref).toMatchObject({ source: 'personal', packageId: 'original-avatar' })
    expect((await getDocFromServer(member)).data()?.appearanceRef).toEqual(ref)
    expect(await service.active()).toMatchObject({ ref })
    await expect(service.publish(built.manifest, built.payloads, expected)).rejects.toThrow(
      'already active',
    )
    await expect(
      service.publish({ ...built.manifest, versionId: 'v-new' }, built.payloads, expected),
    ).rejects.toThrow('already exists')
    const storage = new PersonalAppearanceStorage(db, uid)
    const candidate = await storage.createCandidate(built.manifest)
    await updateDoc(storage.versionRef(uid, candidate), {
      state: 'ready',
      manifestJson: JSON.stringify(built.manifest),
    })
    await storage.clearSlot('candidate')
    expect((await getDocFromServer(member)).data()?.appearanceRef).toEqual(ref)
    expect((await getDocFromServer(doc(db, 'personalAppearances', uid))).data()).toMatchObject({
      activeSlot: 's0',
      candidateSlot: null,
    })
    await updateDoc(member, { appearanceRef: { source: 'default' }, updatedAt: serverTimestamp() })
    expect((await getDocFromServer(member)).data()?.appearanceRef).toEqual({ source: 'default' })
    expect(await service.active()).toMatchObject({ ref })
  })

  test('archives an old image beside a selected Studio appearance', async () => {
    const email = `archive-${crypto.randomUUID()}@team.example.com`
    const credential = GoogleAuthProvider.credential(
      JSON.stringify({ sub: email, email, email_verified: true }),
    )
    const uid = (await signInWithCredential(client.auth, credential)).user.uid
    const db = (await client.connectData()).firestore
    const member = doc(db, 'members', uid)
    await setDoc(member, {
      displayName: 'Archive tester',
      avatar: { presetId: 'default', assetId: 'old-image' },
      appearanceRef: { source: 'official', packageId: 'studio-avatar-one', versionId: 'v1' },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
    const bytes = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWL6n8bwHwAAAP//t07F4gAAAAZJREFUAwAGPAJnX5i+PwAAAABJRU5ErkJggg==',
      ),
      (character) => character.charCodeAt(0),
    )
    const built = await staticAppearancePackage(uid, new Blob([bytes], { type: 'image/png' }))
    const service = new PersonalAppearanceAdapter(
      db,
      uid,
      new DeviceContentStore({ channel: null }),
    )
    const ref = await service.archive(
      built.manifest,
      built.payloads,
      { assetId: 'old-image' },
      true,
    )
    expect((await getDocFromServer(member)).data()?.appearanceRef).toMatchObject({
      source: 'official',
    })
    expect((await service.imports()).map((entry) => entry.ref)).toContainEqual(ref)
    expect(await service.manifest(ref)).toMatchObject({ packageId: 'original-avatar' })
    expect(await service.payload(ref, 'image', 'self')).toBeInstanceOf(Blob)
    const visitor = createTestClient('appearance-migration-visitor')
    try {
      const visitorEmail = `visitor-${crypto.randomUUID()}@team.example.com`
      await signInWithCredential(
        visitor.auth,
        GoogleAuthProvider.credential(
          JSON.stringify({ sub: visitorEmail, email: visitorEmail, email_verified: true }),
        ),
      )
      const visitorDb = (await visitor.connectData()).firestore
      const importDoc = doc(visitorDb, 'personalAppearances', uid, 'imports', 'original-avatar')
      await expect(getDocFromServer(importDoc)).rejects.toThrow()
      await updateDoc(member, { appearanceRef: ref, updatedAt: serverTimestamp() })
      expect((await getDocFromServer(importDoc)).exists()).toBe(true)
    } finally {
      await visitor.dispose()
    }
    const studio = await service.publish(
      { ...built.manifest, packageId: 'studio-package', versionId: 'v1', name: 'Studio package' },
      built.payloads,
    )
    await service.archive(built.manifest, built.payloads, { assetId: 'old-image' }, true)
    expect((await getDocFromServer(member)).data()?.appearanceRef).toEqual(studio)
    expect(await service.active()).toMatchObject({ ref: studio })
    await updateDoc(member, { appearanceRef: ref, updatedAt: serverTimestamp() })
    expect((await getDocFromServer(member)).data()?.appearanceRef).toEqual(ref)
    await service.archive(built.manifest, built.payloads, { assetId: 'old-image' }, true)
    expect((await service.imports()).map((entry) => entry.ref)).toContainEqual(ref)
  })
})
