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
import {
  APPEARANCE_LIMITS,
  AppearanceManifestSchema,
  validateAppearanceManifest,
  type AppearanceManifest,
  type AppearanceRef,
} from '@/shared/assets/appearance-package.dto.ts'
import type {
  PersonalAppearancePort,
  PersonalPayloadInput,
} from '@/kernel/ports/personal-appearance.port.ts'
import { PersonalBlobCache } from './personal-blob-cache.ts'
import { PersonalLoadQueue } from './personal-load-queue.ts'
import { runPersonalDecode } from '@/shared/assets/personal-decode-gate.ts'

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
const refKey = (ref: AppearanceRef): string =>
  ref.source === 'personal' ? `${ref.ownerUid}/${ref.packageId}/${ref.versionId}` : ''
const blobFromBytes = (value: Uint8Array, mime = ''): Blob => {
  const buffer = new ArrayBuffer(value.byteLength)
  new Uint8Array(buffer).set(value)
  return new Blob([buffer], { type: mime })
}

class PersonalAppearanceAdapter implements PersonalAppearancePort {
  private readonly authorized = new Map<
    string,
    { manifest: AppearanceManifest; until: number; slot: Slot }
  >()
  private readonly cache: PersonalBlobCache
  private readonly downloadQueue = new PersonalLoadQueue<Blob>()
  private readonly decodeQueue = new PersonalLoadQueue<Blob>(1)

  constructor(
    private readonly firestore: Firestore,
    private readonly uid: string,
  ) {
    this.cache = new PersonalBlobCache()
  }

  async clear(): Promise<void> {
    this.authorized.clear()
    await this.cache.clearSession(this.uid)
  }

  cacheEnabled(): boolean {
    return this.cache.enabled()
  }
  setCacheEnabled(enabled: boolean): Promise<void> {
    return this.cache.setEnabled(enabled)
  }
  clearCache(): Promise<void> {
    return this.cache.clearCache()
  }
  cacheUsageBytes(): Promise<number | null> {
    return this.cache.usageBytes()
  }
  useExtraFrames(): boolean {
    try {
      return localStorage.getItem('t3-personal-extra-frames') === 'true'
    } catch {
      return false
    }
  }
  setUseExtraFrames(enabled: boolean): void {
    localStorage.setItem('t3-personal-extra-frames', String(enabled))
  }

  async active(): Promise<{
    ref: Extract<AppearanceRef, { source: 'personal' }>
    manifest: AppearanceManifest
  } | null> {
    try {
      const index = indexState((await getDocFromServer(this.indexRef(this.uid))).data())
      if (!index?.activeSlot) return null
      const version = versionState(
        (await getDocFromServer(this.versionRef(this.uid, index.activeSlot))).data(),
      )
      if (!version || version.ownerUid !== this.uid || version.state !== 'ready') return null
      const ref: Extract<AppearanceRef, { source: 'personal' }> = {
        source: 'personal',
        ownerUid: this.uid,
        packageId: version.packageId,
        versionId: version.versionId,
      }
      const manifest = await this.manifest(ref)
      return manifest ? { ref, manifest } : null
    } catch {
      return null
    }
  }

  async publish(
    input: AppearanceManifest,
    payloads: readonly PersonalPayloadInput[],
  ): Promise<AppearanceRef> {
    const manifest: AppearanceManifest = {
      ...input,
      source: 'personal',
      ownerUid: this.uid,
      payloads: input.payloads.map((payload) => {
        const personalPayload = { ...payload }
        delete personalPayload.assetKey
        return personalPayload
      }),
    }
    const problems = validateAppearanceManifest(manifest)
    if (problems.length) throw new Error(problems[0])
    const files = new Map(payloads.map((item) => [item.id, item.blob]))
    if (files.size !== manifest.payloads.length || payloads.length !== files.size)
      throw new Error('The package payload list is incomplete or duplicated.')
    for (const declared of manifest.payloads) {
      const blob = files.get(declared.id)
      if (!blob || blob.size !== declared.byteLength || blob.type !== declared.mime)
        throw new Error(`${declared.id} does not match the manifest.`)
      if ((await this.hash(blob)) !== declared.sha256)
        throw new Error(`${declared.id} has a different SHA-256 hash.`)
      if (!(await this.verifyImage(blob, declared, `publish/${declared.id}`)))
        throw new Error(`${declared.id} could not be decoded at its declared size.`)
    }
    const slot = await this.createCandidate(manifest)
    try {
      for (const declared of manifest.payloads) {
        const blob = files.get(declared.id)
        if (!blob) throw new Error('A payload disappeared during upload.')
        const bytes = Bytes.fromUint8Array(new Uint8Array(await blob.arrayBuffer()))
        await this.writePayload(slot, declared.id, bytes, declared.sha256, declared.mime)
      }
      const version = this.versionRef(this.uid, slot)
      await updateDoc(version, { state: 'ready', manifestJson: JSON.stringify(manifest) })
      const stored = versionState((await getDocFromServer(version)).data())
      if (
        !stored ||
        stored.payloadCount !== manifest.payloads.length ||
        stored.totalBytes !== manifest.payloads.reduce((sum, item) => sum + item.byteLength, 0)
      )
        throw new Error('The stored package is incomplete.')
      for (const declared of manifest.payloads.filter((item) => item.layer === 'base')) {
        const storedPayload = await getDocFromServer(this.payloadRef(this.uid, slot, declared.id))
        const raw: unknown = storedPayload.data()?.bytes
        if (
          !(raw instanceof Bytes) ||
          (await this.hash(blobFromBytes(raw.toUint8Array()))) !== declared.sha256
        )
          throw new Error(`Could not verify ${declared.id} after upload.`)
      }
      await this.clearSlot('previous')
      await this.activate(slot, manifest)
      const ref: AppearanceRef = {
        source: 'personal',
        ownerUid: this.uid,
        packageId: manifest.packageId,
        versionId: manifest.versionId,
      }
      this.authorized.set(refKey(ref), { manifest, until: Date.now() + 15 * 60_000, slot })
      return ref
    } catch (error) {
      await this.clearSlot('candidate').catch(() => undefined)
      throw error
    }
  }

  async manifest(ref: AppearanceRef): Promise<AppearanceManifest | null> {
    if (ref.source !== 'personal') return null
    this.authorized.delete(refKey(ref))
    try {
      const index = indexState((await getDocFromServer(this.indexRef(ref.ownerUid))).data())
      if (!index) return null
      for (const slot of [index.activeSlot, index.previousSlot]) {
        if (!slot) continue
        const version = versionState(
          (await getDocFromServer(this.versionRef(ref.ownerUid, slot))).data(),
        )
        if (
          !version ||
          version.state !== 'ready' ||
          version.packageId !== ref.packageId ||
          version.versionId !== ref.versionId ||
          version.ownerUid !== ref.ownerUid ||
          !version.manifestJson
        )
          continue
        const parsedJson: unknown = JSON.parse(version.manifestJson)
        const parsed = AppearanceManifestSchema.safeParse(parsedJson)
        if (
          !parsed.success ||
          validateAppearanceManifest(parsedJson).length ||
          parsed.data.source !== 'personal' ||
          parsed.data.ownerUid !== ref.ownerUid ||
          parsed.data.packageId !== ref.packageId ||
          parsed.data.versionId !== ref.versionId
        )
          return null
        this.authorized.set(refKey(ref), {
          manifest: parsed.data,
          until: Date.now() + 15 * 60_000,
          slot,
        })
        return parsed.data
      }
    } catch {
      return null
    }
    return null
  }

  async payload(
    ref: AppearanceRef,
    payloadId: string,
    priority: 'self' | 'visible' | 'gallery' = 'visible',
  ): Promise<Blob | null> {
    if (ref.source !== 'personal') return null
    const access = this.authorized.get(refKey(ref))
    if (!access || access.until <= Date.now()) return null
    const declared = access.manifest.payloads.find((item) => item.id === payloadId)
    if (!declared) return null
    const key = `${this.uid}/${refKey(ref)}/${payloadId}`
    const cached = await this.cache.get(key, declared.sha256)
    if (cached) {
      if (await this.verifyImage(cached, declared, key))
        return this.authorized.get(refKey(ref)) === access && access.until > Date.now()
          ? cached
          : null
      await this.cache.evict(key)
    }
    const generation = this.cache.token()
    return this.downloadQueue.load(key, priority, async () => {
      const snapshot = await getDocFromServer(this.payloadRef(ref.ownerUid, access.slot, payloadId))
      const data = snapshot.data()
      const raw: unknown = data?.bytes
      if (!(raw instanceof Bytes)) return null
      const value = raw.toUint8Array()
      if (
        value.byteLength !== declared.byteLength ||
        value.byteLength > APPEARANCE_LIMITS.payloadBytes
      )
        return null
      if (data?.mime !== declared.mime || data?.sha256 !== declared.sha256) return null
      const blob = blobFromBytes(value, declared.mime)
      if (!(await this.verifyImage(blob, declared, key))) return null
      if (
        this.authorized.get(refKey(ref)) !== access ||
        access.until <= Date.now() ||
        generation !== this.cache.token()
      )
        return null
      await this.cache.put(key, declared.sha256, blob, generation)
      return blob
    })
  }

  private verifyImage(
    blob: Blob,
    declared: AppearanceManifest['payloads'][number],
    key: string,
  ): Promise<boolean> {
    return this.decodeQueue
      .load(key, 'visible', async () => {
        if (
          blob.size !== declared.byteLength ||
          blob.type !== declared.mime ||
          (await this.hash(blob)) !== declared.sha256
        )
          return null
        const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer())
        const png =
          header.length >= 8 &&
          [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => header[index] === byte)
        const webp =
          header.length >= 12 &&
          String.fromCharCode(...header.slice(0, 4)) === 'RIFF' &&
          String.fromCharCode(...header.slice(8, 12)) === 'WEBP'
        if (declared.mime === 'image/png' ? !png : !webp) return null
        if (typeof createImageBitmap === 'function') {
          const valid = await runPersonalDecode(async () => {
            const bitmap = await createImageBitmap(blob)
            const matches =
              bitmap.width === declared.width &&
              bitmap.height === declared.height &&
              bitmap.width <= APPEARANCE_LIMITS.atlasSide &&
              bitmap.height <= APPEARANCE_LIMITS.atlasSide &&
              bitmap.width * bitmap.height * 4 <= APPEARANCE_LIMITS.atlasRgbaBytes
            bitmap.close()
            return matches
          })
          if (!valid) return null
        }
        return blob
      })
      .then((result) => result !== null)
  }

  private async hash(blob: Blob): Promise<string> {
    const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
  }

  private indexRef(uid: string) {
    return doc(this.firestore, 'personalAppearances', uid)
  }
  private versionRef(uid: string, slot: Slot) {
    return doc(this.firestore, 'personalAppearances', uid, 'versions', slot)
  }
  private payloadRef(uid: string, slot: Slot, id: string) {
    return doc(this.firestore, 'personalAppearances', uid, 'versions', slot, 'payloads', id)
  }

  private async createCandidate(manifest: AppearanceManifest): Promise<Slot> {
    const target = this.indexRef(this.uid)
    return runTransaction(this.firestore, async (transaction) => {
      const current = indexState((await transaction.get(target)).data())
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

  private async writePayload(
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

  private async activate(slot: Slot, manifest: AppearanceManifest): Promise<void> {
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
      if (
        !index ||
        index.candidateSlot !== slot ||
        index.previousSlot ||
        !memberSnapshot.exists() ||
        !version ||
        version.state !== 'ready'
      )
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

  private async clearSlot(kind: 'candidate' | 'previous'): Promise<void> {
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

export { PersonalAppearanceAdapter }
