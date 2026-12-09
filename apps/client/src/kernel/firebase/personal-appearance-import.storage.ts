import { Bytes, doc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore'
import type { AppearanceManifest, AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'
import type {
  LegacyAppearanceExpectation,
  PersonalPayloadInput,
} from '@/kernel/ports/personal-appearance.port.ts'
import { versionState } from './personal-appearance-storage.ts'

const IMPORT_IDS = ['original-avatar', 'original-actions'] as const
type ImportId = (typeof IMPORT_IDS)[number]

const importId = (value: string): ImportId | null =>
  IMPORT_IDS.find((item) => item === value) ?? null

class PersonalAppearanceImportStorage {
  constructor(
    private readonly firestore: Firestore,
    private readonly uid: string,
  ) {}

  importRef(uid: string, id: ImportId) {
    return doc(this.firestore, 'personalAppearances', uid, 'imports', id)
  }

  payloadRef(uid: string, id: ImportId, payloadId: string) {
    return doc(this.importRef(uid, id), 'payloads', payloadId)
  }

  async upsert(
    manifest: AppearanceManifest,
    payloads: readonly PersonalPayloadInput[],
    expected: LegacyAppearanceExpectation,
    activateWhenUnselected: boolean,
  ): Promise<Extract<AppearanceRef, { source: 'personal' }>> {
    const id = importId(manifest.packageId)
    if (!id) throw new Error('This original appearance has an invalid package ID.')
    const ref: Extract<AppearanceRef, { source: 'personal' }> = {
      source: 'personal',
      ownerUid: this.uid,
      packageId: id,
      versionId: manifest.versionId,
    }
    const files = await Promise.all(
      payloads.map(async ({ id: payloadId, blob }) => ({
        id: payloadId,
        bytes: Bytes.fromUint8Array(new Uint8Array(await blob.arrayBuffer())),
      })),
    )
    const target = this.importRef(this.uid, id)
    const memberRef = doc(this.firestore, 'members', this.uid)
    await runTransaction(this.firestore, async (transaction) => {
      const [memberSnapshot, importSnapshot] = await Promise.all([
        transaction.get(memberRef),
        transaction.get(target),
      ])
      const member = memberSnapshot.data()
      const avatar = member?.avatar
      if (
        !memberSnapshot.exists() ||
        avatar?.assetId !== expected.assetId ||
        avatar?.actionAssetId !== expected.actionAssetId ||
        avatar?.customImageUrl !== expected.customImageUrl
      )
        throw new Error('The original appearance changed during migration.')
      const previous = versionState(importSnapshot.data())
      const currentRef = member?.appearanceRef
      const usesThisImport =
        currentRef?.source === 'personal' &&
        currentRef.ownerUid === this.uid &&
        currentRef.packageId === id
      const shouldActivate = activateWhenUnselected && (!currentRef || usesThisImport)
      if (previous?.versionId !== manifest.versionId) {
        for (const file of files) {
          const declared = manifest.payloads.find((payload) => payload.id === file.id)
          if (!declared) throw new Error('An original image payload is missing.')
          transaction.set(this.payloadRef(this.uid, id, file.id), {
            id: file.id,
            bytes: file.bytes,
            sha256: declared.sha256,
            mime: declared.mime,
          })
        }
        transaction.set(target, {
          packageId: id,
          versionId: manifest.versionId,
          ownerUid: this.uid,
          state: 'ready',
          payloadCount: manifest.payloads.length,
          totalBytes: manifest.payloads.reduce((sum, payload) => sum + payload.byteLength, 0),
          changedPayloadId: '',
          manifestJson: JSON.stringify(manifest),
        })
      }
      if (shouldActivate && (currentRef?.versionId !== ref.versionId || !usesThisImport))
        transaction.update(memberRef, { appearanceRef: ref, updatedAt: serverTimestamp() })
    })
    return ref
  }
}

export { IMPORT_IDS, PersonalAppearanceImportStorage, importId }
export type { ImportId }
