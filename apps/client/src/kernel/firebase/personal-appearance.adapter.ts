import { Bytes, getDocFromServer, updateDoc, type Firestore } from 'firebase/firestore'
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
  LegacyAppearanceExpectation,
} from '@/kernel/ports/personal-appearance.port.ts'
import { PersonalBlobCache } from './personal-blob-cache.ts'
import {
  PersonalAppearanceStorage,
  indexState,
  versionState,
  type Slot,
} from './personal-appearance-storage.ts'
import { PersonalLoadQueue } from './personal-load-queue.ts'
import { runPersonalDecode } from '@/shared/assets/personal-decode-gate.ts'

const refKey = (ref: AppearanceRef): string =>
  ref.source === 'personal' ? `${ref.ownerUid}/${ref.packageId}/${ref.versionId}` : ''
const blobFromBytes = (value: Uint8Array, mime = ''): Blob => {
  const buffer = new ArrayBuffer(value.byteLength)
  new Uint8Array(buffer).set(value)
  return new Blob([buffer], { type: mime })
}

const parsePersonalManifest = (
  ref: Extract<AppearanceRef, { source: 'personal' }>,
  version: ReturnType<typeof versionState>,
): AppearanceManifest | null => {
  if (
    !version ||
    version.state !== 'ready' ||
    version.packageId !== ref.packageId ||
    version.versionId !== ref.versionId ||
    version.ownerUid !== ref.ownerUid ||
    !version.manifestJson
  )
    return null
  const parsedJson: unknown = JSON.parse(version.manifestJson)
  const parsed = AppearanceManifestSchema.safeParse(parsedJson)
  if (!parsed.success || validateAppearanceManifest(parsedJson).length) return null
  const manifest = parsed.data
  return manifest.source === 'personal' &&
    manifest.ownerUid === ref.ownerUid &&
    manifest.packageId === ref.packageId &&
    manifest.versionId === ref.versionId
    ? manifest
    : null
}

class PersonalAppearanceAdapter implements PersonalAppearancePort {
  private readonly authorized = new Map<
    string,
    { manifest: AppearanceManifest; until: number; slot: Slot }
  >()
  private readonly storage: PersonalAppearanceStorage
  private readonly cache: PersonalBlobCache
  private readonly downloadQueue = new PersonalLoadQueue<Blob>()
  private readonly decodeQueue = new PersonalLoadQueue<Blob>(1)

  constructor(
    private readonly firestore: Firestore,
    private readonly uid: string,
  ) {
    this.storage = new PersonalAppearanceStorage(firestore, uid)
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
      const index = indexState((await getDocFromServer(this.storage.indexRef(this.uid))).data())
      if (!index?.activeSlot) return null
      const version = versionState(
        (await getDocFromServer(this.storage.versionRef(this.uid, index.activeSlot))).data(),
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
    expectedLegacy?: LegacyAppearanceExpectation,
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
    const files = await this.validatePayloads(manifest, payloads)
    const active = await this.active()
    if (active?.ref.packageId === manifest.packageId && active.ref.versionId === manifest.versionId)
      throw new Error('This package version is already active.')
    const slot = await this.storage.createCandidate(manifest, expectedLegacy !== undefined)
    try {
      for (const declared of manifest.payloads) {
        const blob = files.get(declared.id)
        if (!blob) throw new Error('A payload disappeared during upload.')
        const bytes = Bytes.fromUint8Array(new Uint8Array(await blob.arrayBuffer()))
        await this.storage.writePayload(slot, declared.id, bytes, declared.sha256, declared.mime)
      }
      const version = this.storage.versionRef(this.uid, slot)
      await updateDoc(version, { state: 'ready', manifestJson: JSON.stringify(manifest) })
      const stored = versionState((await getDocFromServer(version)).data())
      if (
        !stored ||
        stored.payloadCount !== manifest.payloads.length ||
        stored.totalBytes !== manifest.payloads.reduce((sum, item) => sum + item.byteLength, 0)
      )
        throw new Error('The stored package is incomplete.')
      for (const declared of manifest.payloads.filter((item) => item.layer === 'base')) {
        const storedPayload = await getDocFromServer(
          this.storage.payloadRef(this.uid, slot, declared.id),
        )
        const raw: unknown = storedPayload.data()?.bytes
        if (
          !(raw instanceof Bytes) ||
          (await this.hash(blobFromBytes(raw.toUint8Array()))) !== declared.sha256
        )
          throw new Error(`Could not verify ${declared.id} after upload.`)
      }
      await this.storage.clearSlot('previous')
      await this.storage.activate(slot, manifest, expectedLegacy)
      const ref: AppearanceRef = {
        source: 'personal',
        ownerUid: this.uid,
        packageId: manifest.packageId,
        versionId: manifest.versionId,
      }
      this.authorized.set(refKey(ref), { manifest, until: Date.now() + 15 * 60_000, slot })
      return ref
    } catch (error) {
      await this.storage.clearSlot('candidate').catch(() => undefined)
      throw error
    }
  }

  async manifest(ref: AppearanceRef): Promise<AppearanceManifest | null> {
    if (ref.source !== 'personal') return null
    this.authorized.delete(refKey(ref))
    try {
      const index = indexState((await getDocFromServer(this.storage.indexRef(ref.ownerUid))).data())
      if (!index) return null
      for (const slot of [index.activeSlot, index.previousSlot]) {
        if (!slot) continue
        const version = versionState(
          (await getDocFromServer(this.storage.versionRef(ref.ownerUid, slot))).data(),
        )
        const parsed = parsePersonalManifest(ref, version)
        if (!parsed) continue
        this.authorized.set(refKey(ref), {
          manifest: parsed,
          until: Date.now() + 15 * 60_000,
          slot,
        })
        return parsed
      }
    } catch {
      return null
    }
    return null
  }

  private async validatePayloads(
    manifest: AppearanceManifest,
    payloads: readonly PersonalPayloadInput[],
  ): Promise<Map<string, Blob>> {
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
    return files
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
      const snapshot = await getDocFromServer(
        this.storage.payloadRef(ref.ownerUid, access.slot, payloadId),
      )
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
}

export { PersonalAppearanceAdapter }
