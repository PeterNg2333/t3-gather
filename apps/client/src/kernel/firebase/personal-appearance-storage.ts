import {
  Bytes,
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  runTransaction,
  serverTimestamp,
  updateDoc,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore'
import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import type { LegacyAppearanceExpectation } from '@/kernel/ports/personal-appearance.port.ts'

type Slot = 's0' | 's1' | 's2'
type Pointer = Slot | null

interface IndexState {
  activeSlot: Pointer
  previousSlot: Pointer
  candidateSlot: Pointer
  revision: number
}

interface VersionState {
  packageId: string
  versionId: string
  ownerUid: string
  state: 'candidate' | 'ready' | 'retiring'
  payloadCount: number
  totalBytes: number
  changedPayloadId: string
  manifestJson?: string
}

const SLOTS: readonly Slot[] = ['s0', 's1', 's2']
const pointer = (value: unknown): Pointer => SLOTS.find((item) => item === value) ?? null
const indexState = (raw: DocumentData | undefined): IndexState | null => {
  if (!raw || !Number.isSafeInteger(raw.revision)) return null
  return {
    activeSlot: pointer(raw.activeSlot),
    previousSlot: pointer(raw.previousSlot),
    candidateSlot: pointer(raw.candidateSlot),
    revision: raw.revision as number,
  }
}
const versionState = (raw: DocumentData | undefined): VersionState | null => {
  if (!raw || typeof raw.packageId !== 'string' || typeof raw.versionId !== 'string') return null
  if (!Number.isSafeInteger(raw.payloadCount) || !Number.isSafeInteger(raw.totalBytes)) return null
  if (raw.state !== 'candidate' && raw.state !== 'ready' && raw.state !== 'retiring') return null
  return {
    packageId: raw.packageId as string,
    versionId: raw.versionId as string,
    ownerUid: raw.ownerUid as string,
    state: raw.state,
    payloadCount: raw.payloadCount as number,
    totalBytes: raw.totalBytes as number,
    changedPayloadId: raw.changedPayloadId as string,
    ...(typeof raw.manifestJson === 'string' ? { manifestJson: raw.manifestJson } : {}),
  }
}
class PersonalAppearanceStorage {
  constructor(
    private readonly firestore: Firestore,
    private readonly uid: string,
  ) {}

  indexRef(uid: string) {
    return doc(this.firestore, 'personalAppearances', uid)
  }
  versionRef(uid: string, slot: Slot) {
    return doc(this.firestore, 'personalAppearances', uid, 'versions', slot)
  }
  payloadRef(uid: string, slot: Slot, id: string) {
    return doc(this.firestore, 'personalAppearances', uid, 'versions', slot, 'payloads', id)
  }

  async createCandidate(manifest: AppearanceManifest, requireEmpty = false): Promise<Slot> {
    const target = this.indexRef(this.uid)
    return runTransaction(this.firestore, async (transaction) => {
      const current = indexState((await transaction.get(target)).data())
      if (requireEmpty && (current?.activeSlot || current?.previousSlot))
        throw new Error('A personal appearance already exists.')
      if (current?.candidateSlot) throw new Error('A package is already being uploaded.')
      const occupied = new Set([current?.activeSlot, current?.previousSlot])
      const slot = SLOTS.find((item) => !occupied.has(item))
      if (!slot) throw new Error('All three package version slots are in use.')
      const version = this.versionRef(this.uid, slot)
      if ((await transaction.get(version)).exists())
        throw new Error('An old package still occupies this slot.')
      if (current)
        transaction.update(target, {
          ...current,
          candidateSlot: slot,
          revision: current.revision + 1,
        })
      else
        transaction.set(target, {
          activeSlot: null,
          previousSlot: null,
          candidateSlot: slot,
          revision: 0,
        })
      transaction.set(version, {
        packageId: manifest.packageId,
        versionId: manifest.versionId,
        ownerUid: this.uid,
        state: 'candidate',
        payloadCount: 0,
        totalBytes: 0,
        changedPayloadId: '',
      })
      return slot
    })
  }

  async writePayload(
    slot: Slot,
    id: string,
    bytes: Bytes,
    sha256: string,
    mime: string,
  ): Promise<void> {
    const version = this.versionRef(this.uid, slot)
    const payload = this.payloadRef(this.uid, slot, id)
    await runTransaction(this.firestore, async (transaction) => {
      const current = versionState((await transaction.get(version)).data())
      if (!current || current.state !== 'candidate')
        throw new Error('The candidate is no longer writable.')
      transaction.set(payload, { id, bytes, sha256, mime })
      transaction.update(version, {
        payloadCount: current.payloadCount + 1,
        totalBytes: current.totalBytes + bytes.toUint8Array().byteLength,
        changedPayloadId: id,
      })
    })
  }

  async activate(
    slot: Slot,
    manifest: AppearanceManifest,
    expectedLegacy?: LegacyAppearanceExpectation,
  ): Promise<void> {
    const indexRef = this.indexRef(this.uid)
    const memberRef = doc(this.firestore, 'members', this.uid)
    const versionRef = this.versionRef(this.uid, slot)
    await runTransaction(this.firestore, async (transaction) => {
      const [indexSnapshot, versionSnapshot, memberSnapshot] = await Promise.all([
        transaction.get(indexRef),
        transaction.get(versionRef),
        transaction.get(memberRef),
      ])
      const index = indexState(indexSnapshot.data())
      const version = versionState(versionSnapshot.data())
      if (!index || !version || !memberSnapshot.exists())
        throw new Error('The package changed before activation.')
      const member = memberSnapshot.data()
      const avatar = member?.avatar
      const legacyChanged =
        expectedLegacy !== undefined &&
        (index.activeSlot !== null ||
          member?.appearanceRef !== undefined ||
          avatar?.assetId !== expectedLegacy.assetId ||
          avatar?.actionAssetId !== expectedLegacy.actionAssetId ||
          avatar?.customImageUrl !== expectedLegacy.customImageUrl)
      const slotChanged = index.candidateSlot !== slot || Boolean(index.previousSlot)
      if (slotChanged || version.state !== 'ready' || legacyChanged)
        throw new Error('The package changed before activation.')
      transaction.update(indexRef, {
        activeSlot: slot,
        previousSlot: index.activeSlot,
        candidateSlot: null,
        revision: index.revision + 1,
      })
      transaction.update(memberRef, {
        appearanceRef: {
          source: 'personal',
          ownerUid: this.uid,
          packageId: manifest.packageId,
          versionId: manifest.versionId,
        },
        updatedAt: serverTimestamp(),
      })
    })
  }

  async clearSlot(kind: 'candidate' | 'previous'): Promise<void> {
    const indexRef = this.indexRef(this.uid)
    const index = indexState((await getDocFromServer(indexRef)).data())
    const slot = kind === 'candidate' ? index?.candidateSlot : index?.previousSlot
    if (!index || !slot) return
    const versionRef = this.versionRef(this.uid, slot)
    const version = versionState((await getDocFromServer(versionRef)).data())
    if (version?.state === 'ready') await updateDoc(versionRef, { state: 'retiring' })
    if (version) {
      const payloads = await getDocsFromServer(collection(versionRef, 'payloads'))
      for (const payload of payloads.docs) {
        await runTransaction(this.firestore, async (transaction) => {
          const [versionSnapshot, payloadSnapshot] = await Promise.all([
            transaction.get(versionRef),
            transaction.get(payload.ref),
          ])
          const current = versionState(versionSnapshot.data())
          const raw: unknown = payloadSnapshot.data()?.bytes
          if (!current || !(raw instanceof Bytes))
            throw new Error('The package changed during cleanup.')
          transaction.delete(payload.ref)
          transaction.update(versionRef, {
            payloadCount: current.payloadCount - 1,
            totalBytes: current.totalBytes - raw.toUint8Array().byteLength,
            changedPayloadId: payload.id,
          })
        })
      }
    }
    await runTransaction(this.firestore, async (transaction) => {
      const [indexSnapshot, versionSnapshot] = await Promise.all([
        transaction.get(indexRef),
        transaction.get(versionRef),
      ])
      const latest = indexState(indexSnapshot.data())
      const remaining = versionState(versionSnapshot.data())
      if (
        !latest ||
        (kind === 'candidate' ? latest.candidateSlot : latest.previousSlot) !== slot ||
        (remaining && remaining.payloadCount !== 0)
      )
        throw new Error('The package changed during cleanup.')
      if (remaining) transaction.delete(versionRef)
      transaction.update(indexRef, {
        [kind === 'candidate' ? 'candidateSlot' : 'previousSlot']: null,
        revision: latest.revision + 1,
      })
    })
  }
}

export { PersonalAppearanceStorage, SLOTS, indexState, versionState }
export type { Slot }
