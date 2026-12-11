import {
  Bytes,
  getDocFromCache,
  getDocFromServer,
  updateDoc,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore'
import {
  APPEARANCE_LIMITS,
  validateAppearanceManifest,
  type AppearanceManifest,
  type AppearanceRef,
} from '@/shared/assets/appearance-package.dto.ts'
import type {
  PersonalAppearancePort,
  PersonalPayloadInput,
  LegacyAppearanceExpectation,
} from '@/kernel/ports/personal-appearance.port.ts'
import { contentKey } from '@/kernel/host/content-key.helper.ts'
import type { ContentPriority, ContentStore } from '@/kernel/ports/content.port.ts'
import { blobFromBytes, parsePersonalManifest, refKey } from './personal-appearance-codec.helper.ts'
import {
  IMPORT_IDS,
  PersonalAppearanceImportStorage,
  importId,
  type ImportId,
} from './personal-appearance-import.storage.ts'
import {
  PersonalAppearanceStorage,
  SLOTS,
  indexState,
  versionState,
  type Slot,
} from './personal-appearance-storage.ts'
import { PersonalPayloadVerifier, type DeclaredPayload } from './personal-payload-verify.service.ts'

type PersonalRef = Extract<AppearanceRef, { source: 'personal' }>

interface Location {
  slot: Slot | null
  importId: ImportId | null
}

interface Known {
  manifest: AppearanceManifest
  locate(): Promise<Location | null>
}

interface Access extends Known {
  until: number
}

const AUTHORIZED_MS = 15 * 60_000

const fixed = (location: Location) => () => Promise.resolve(location)

const permissionDenied = (cause: unknown): boolean =>
  typeof cause === 'object' &&
  cause !== null &&
  'code' in cause &&
  cause.code === 'permission-denied'

const cachedVersion = async (reference: DocumentReference) => {
  try {
    return versionState((await getDocFromCache(reference)).data())
  } catch {
    return null
  }
}

class PersonalAppearanceAdapter implements PersonalAppearancePort {
  private readonly authorized = new Map<string, Access>()
  private readonly known = new Map<string, Known>()
  private readonly storage: PersonalAppearanceStorage
  private readonly importStorage: PersonalAppearanceImportStorage
  private readonly verifier = new PersonalPayloadVerifier()
  private generation = 0

  constructor(
    private readonly firestore: Firestore,
    private readonly uid: string,
    private readonly content: ContentStore,
  ) {
    this.storage = new PersonalAppearanceStorage(firestore, uid)
    this.importStorage = new PersonalAppearanceImportStorage(firestore, uid)
  }

  async clear(): Promise<void> {
    this.generation += 1
    this.authorized.clear()
    this.known.clear()
    await this.content.clear()
  }

  cacheEnabled(): boolean {
    return this.content.enabled()
  }
  setCacheEnabled(enabled: boolean): Promise<void> {
    return this.content.setEnabled(enabled)
  }
  clearCache(): Promise<void> {
    return this.content.clear()
  }
  cacheUsageBytes(): Promise<number | null> {
    return this.content.usageBytes()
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
    } catch (cause) {
      if (permissionDenied(cause)) return null
      throw cause
    }
  }

  async imports(): Promise<
    readonly {
      ref: Extract<AppearanceRef, { source: 'personal' }>
      manifest: AppearanceManifest
    }[]
  > {
    const results: {
      ref: Extract<AppearanceRef, { source: 'personal' }>
      manifest: AppearanceManifest
    }[] = []
    for (const id of IMPORT_IDS) {
      const version = versionState(
        (await getDocFromServer(this.importStorage.importRef(this.uid, id))).data(),
      )
      if (!version) continue
      const ref: Extract<AppearanceRef, { source: 'personal' }> = {
        source: 'personal',
        ownerUid: this.uid,
        packageId: id,
        versionId: version.versionId,
      }
      const manifest = parsePersonalManifest(ref, version)
      if (!manifest) continue
      this.authorize(ref, { manifest, locate: fixed({ slot: null, importId: id }) })
      results.push({ ref, manifest })
    }
    return results
  }

  async archive(
    input: AppearanceManifest,
    payloads: readonly PersonalPayloadInput[],
    expectedLegacy: LegacyAppearanceExpectation,
    activateWhenUnselected: boolean,
  ): Promise<Extract<AppearanceRef, { source: 'personal' }>> {
    const manifest: AppearanceManifest = { ...input, source: 'personal', ownerUid: this.uid }
    const problems = validateAppearanceManifest(manifest)
    if (problems.length) throw new Error(problems[0])
    await this.validatePayloads(manifest, payloads)
    const ref = await this.importStorage.upsert(
      manifest,
      payloads,
      expectedLegacy,
      activateWhenUnselected,
    )
    const id = importId(ref.packageId)
    if (!id) throw new Error('The original appearance has an invalid package ID.')
    this.authorize(ref, { manifest, locate: fixed({ slot: null, importId: id }) })
    return ref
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
          (await this.verifier.hash(blobFromBytes(raw.toUint8Array()))) !== declared.sha256
        )
          throw new Error(`Could not verify ${declared.id} after upload.`)
      }
      await this.storage.clearSlot('previous')
      await this.storage.activate(slot, manifest, expectedLegacy)
      const ref: PersonalRef = {
        source: 'personal',
        ownerUid: this.uid,
        packageId: manifest.packageId,
        versionId: manifest.versionId,
      }
      this.authorize(ref, { manifest, locate: fixed({ slot, importId: null }) })
      return ref
    } catch (error) {
      await this.storage.clearSlot('candidate').catch(() => undefined)
      throw error
    }
  }

  async manifest(ref: AppearanceRef): Promise<AppearanceManifest | null> {
    if (ref.source !== 'personal') return null
    this.authorized.delete(refKey(ref))
    const known =
      this.known.get(refKey(ref)) ??
      (await this.cachedManifest(ref)) ??
      (await this.serverManifest(ref))
    if (!known) return null
    this.authorize(ref, known)
    return known.manifest
  }

  private authorize(ref: PersonalRef, known: Known): void {
    this.known.set(refKey(ref), { manifest: known.manifest, locate: known.locate })
    this.authorized.set(refKey(ref), { ...known, until: Date.now() + AUTHORIZED_MS })
  }

  private async cachedManifest(ref: PersonalRef): Promise<Known | null> {
    const id = importId(ref.packageId)
    if (id) {
      const parsed = parsePersonalManifest(
        ref,
        await cachedVersion(this.importStorage.importRef(ref.ownerUid, id)),
      )
      if (parsed) return { manifest: parsed, locate: fixed({ slot: null, importId: id }) }
    }
    for (const slot of SLOTS) {
      const parsed = parsePersonalManifest(
        ref,
        await cachedVersion(this.storage.versionRef(ref.ownerUid, slot)),
      )
      if (!parsed) continue
      let located: Promise<Location | null> | null = null
      const locate = () =>
        (located ??= this.serverManifest(ref)
          .then((fresh) => fresh?.locate() ?? null)
          .catch((error: unknown) => {
            located = null
            throw error
          }))
      return { manifest: parsed, locate }
    }
    return null
  }

  private async serverManifest(ref: PersonalRef): Promise<Known | null> {
    try {
      const index = indexState((await getDocFromServer(this.storage.indexRef(ref.ownerUid))).data())
      for (const slot of [index?.activeSlot, index?.previousSlot]) {
        if (!slot) continue
        const version = versionState(
          (await getDocFromServer(this.storage.versionRef(ref.ownerUid, slot))).data(),
        )
        const parsed = parsePersonalManifest(ref, version)
        if (parsed) return { manifest: parsed, locate: fixed({ slot, importId: null }) }
      }
      const id = importId(ref.packageId)
      if (!id) return null
      const version = versionState(
        (await getDocFromServer(this.importStorage.importRef(ref.ownerUid, id))).data(),
      )
      const parsed = parsePersonalManifest(ref, version)
      return parsed ? { manifest: parsed, locate: fixed({ slot: null, importId: id }) } : null
    } catch (cause) {
      if (permissionDenied(cause)) return null
      throw cause
    }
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
      if ((await this.verifier.hash(blob)) !== declared.sha256)
        throw new Error(`${declared.id} has a different SHA-256 hash.`)
      if (!(await this.verifier.verify(blob, declared, `publish/${declared.id}`, 'self')))
        throw new Error(`${declared.id} could not be decoded at its declared size.`)
    }
    return files
  }

  async payload(
    ref: AppearanceRef,
    payloadId: string,
    priority: ContentPriority = 'visible',
  ): Promise<Blob | null> {
    if (ref.source !== 'personal') return null
    const access = this.authorized.get(refKey(ref))
    if (!access) return null
    if (access.until <= Date.now())
      throw new Error('Appearance authorization needs to be refreshed.')
    const generation = this.generation
    const declared = access.manifest.payloads.find((item) => item.id === payloadId)
    if (!declared) return null
    const key = contentKey({
      kind: 'appearance',
      scope: [ref.ownerUid, ref.packageId],
      version: ref.versionId,
      name: payloadId,
      sha256: declared.sha256,
    })
    if (!key) return null
    const blob = await this.content.load(
      key,
      this.verifier.kind(declared, key, priority),
      () => this.download(ref, access, declared, key, priority),
      priority,
    )
    if (this.generation !== generation) return null
    if (access.until <= Date.now())
      throw new Error('Appearance authorization needs to be refreshed.')
    return blob
  }

  private async download(
    ref: PersonalRef,
    access: Access,
    declared: DeclaredPayload,
    key: string,
    priority: ContentPriority,
  ): Promise<Blob | null> {
    const generation = this.generation
    const location = await access.locate()
    const payloadRef = location?.slot
      ? this.storage.payloadRef(ref.ownerUid, location.slot, declared.id)
      : location?.importId
        ? this.importStorage.payloadRef(ref.ownerUid, location.importId, declared.id)
        : null
    if (!payloadRef) return null
    const data = await getDocFromServer(payloadRef)
      .then((snapshot) => snapshot.data())
      .catch((cause: unknown) => {
        if (permissionDenied(cause)) return undefined
        throw cause
      })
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
    if (!(await this.verifier.verify(blob, declared, key, priority))) return null
    if (this.generation !== generation) return null
    if (access.until <= Date.now())
      throw new Error('Appearance authorization needs to be refreshed.')
    return blob
  }
}

export { PersonalAppearanceAdapter }
