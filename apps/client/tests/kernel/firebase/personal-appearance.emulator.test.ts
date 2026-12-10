import {
  Bytes,
  doc,
  getDocFromServer,
  runTransaction,
  setDoc,
  writeBatch,
} from 'firebase/firestore'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { createTestClient, signInTestUser } from './emulator.helper.ts'

const clients = [
  createTestClient('personal-alice'),
  createTestClient('personal-bob'),
  createTestClient('personal-carol'),
]
let ownerUid = ''
let viewerUid = ''
let carolUid = ''
let ownerDb: Awaited<ReturnType<(typeof clients)[number]['connectData']>>['firestore']
let viewerDb: typeof ownerDb
let carolDb: typeof ownerDb

beforeAll(async () => {
  ownerUid = await signInTestUser(clients[0], 'alice')
  viewerUid = await signInTestUser(clients[1], 'bob')
  carolUid = await signInTestUser(clients[2], 'carol')
  ownerDb = (await clients[0].connectData()).firestore
  viewerDb = (await clients[1].connectData()).firestore
  carolDb = (await clients[2].connectData()).firestore
})

afterAll(async () => {
  await Promise.all(clients.map((client) => client.dispose()))
})

describe('personal appearance storage', () => {
  const upload = async (
    database: typeof ownerDb,
    version: ReturnType<typeof doc>,
    id: string,
    length: number,
  ) => {
    const image = Bytes.fromUint8Array(new Uint8Array(length))
    const payload = doc(database, version.path, 'payloads', id)
    await runTransaction(database, async (transaction) => {
      const current = await transaction.get(version)
      const data = current.data()
      if (!data) throw new Error('Version missing')
      transaction.set(payload, { id, bytes: image, sha256: 'a'.repeat(64), mime: 'image/png' })
      transaction.update(version, {
        payloadCount: data.payloadCount + 1,
        totalBytes: data.totalBytes + length,
        changedPayloadId: id,
      })
    })
  }

  test('bounds immutable payloads and shows only ready versions to teammates', async () => {
    const index = doc(ownerDb, 'personalAppearances', ownerUid)
    const version = doc(ownerDb, 'personalAppearances', ownerUid, 'versions', 's0')
    const payload = doc(
      ownerDb,
      'personalAppearances',
      ownerUid,
      'versions',
      's0',
      'payloads',
      'thumbnail',
    )
    const viewerVersion = doc(viewerDb, version.path)
    const viewerPayload = doc(viewerDb, payload.path)
    const setup = writeBatch(ownerDb)
    setup.set(index, { activeSlot: null, previousSlot: null, candidateSlot: 's0', revision: 0 })
    setup.set(version, {
      packageId: 'test-pack',
      versionId: 'v1',
      ownerUid,
      state: 'candidate',
      payloadCount: 0,
      totalBytes: 0,
      changedPayloadId: '',
    })
    await setup.commit()
    await expect(getDocFromServer(viewerVersion)).rejects.toThrow()
    await expect(
      setDoc(doc(viewerDb, version.path), {
        packageId: 'other-pack',
        versionId: 'v1',
        ownerUid,
        state: 'candidate',
        payloadCount: 0,
        totalBytes: 0,
        changedPayloadId: '',
      }),
    ).rejects.toThrow()
    const image = Bytes.fromUint8Array(new Uint8Array([137, 80, 78, 71]))
    await upload(ownerDb, version, 'thumbnail', 4)
    await expect(getDocFromServer(viewerPayload)).rejects.toThrow()
    await expect(
      setDoc(payload, { id: 'thumbnail', bytes: image, sha256: 'a'.repeat(64), mime: 'image/png' }),
    ).rejects.toThrow()
    await expect(upload(ownerDb, version, 'oversize', 262145)).rejects.toThrow()
    await setDoc(version, {
      packageId: 'test-pack',
      versionId: 'v1',
      ownerUid,
      state: 'ready',
      payloadCount: 1,
      totalBytes: 4,
      changedPayloadId: 'thumbnail',
      manifestJson: '{}',
    })
    await setDoc(index, { activeSlot: 's0', previousSlot: null, candidateSlot: null, revision: 1 })
    expect((await getDocFromServer(viewerVersion)).data()?.state).toBe('ready')
    expect((await getDocFromServer(viewerPayload)).data()?.id).toBe('thumbnail')
  })

  test('enforces the aggregate 4 MiB and 48 payload limits in transactions', async () => {
    const index = doc(viewerDb, 'personalAppearances', viewerUid)
    const version = doc(viewerDb, index.path, 'versions', 's0')
    const setup = writeBatch(viewerDb)
    setup.set(index, { activeSlot: null, previousSlot: null, candidateSlot: 's0', revision: 0 })
    setup.set(version, {
      packageId: 'bounds-pack',
      versionId: 'v1',
      ownerUid: viewerUid,
      state: 'candidate',
      payloadCount: 0,
      totalBytes: 0,
      changedPayloadId: '',
    })
    await setup.commit()
    for (let index = 0; index < 16; index += 1)
      await upload(viewerDb, version, `part-${index}`, 262144)
    expect((await getDocFromServer(version)).data()?.totalBytes).toBe(4194304)
    await expect(upload(viewerDb, version, 'part-17', 1)).rejects.toThrow()
    expect((await getDocFromServer(version)).data()?.payloadCount).toBe(16)
    const carolIndex = doc(carolDb, 'personalAppearances', carolUid)
    const carolVersion = doc(carolDb, carolIndex.path, 'versions', 's0')
    const carolSetup = writeBatch(carolDb)
    carolSetup.set(carolIndex, {
      activeSlot: null,
      previousSlot: null,
      candidateSlot: 's0',
      revision: 0,
    })
    carolSetup.set(carolVersion, {
      packageId: 'count-pack',
      versionId: 'v1',
      ownerUid: carolUid,
      state: 'candidate',
      payloadCount: 0,
      totalBytes: 0,
      changedPayloadId: '',
    })
    await carolSetup.commit()
    for (let index = 0; index < 48; index += 1)
      await upload(carolDb, carolVersion, `part-${index}`, 1)
    await expect(upload(carolDb, carolVersion, 'part-49', 1)).rejects.toThrow()
    expect((await getDocFromServer(carolVersion)).data()?.payloadCount).toBe(48)
  })
})
