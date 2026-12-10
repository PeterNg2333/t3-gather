import type { AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'

const personalKey = (ref: AppearanceRef): string =>
  ref.source === 'personal' ? `${ref.ownerUid}/${ref.packageId}/${ref.versionId}` : ''

const appearanceKey = (ref: AppearanceRef | undefined): string => {
  if (!ref || ref.source === 'default') return 'default'
  const owner = ref.source === 'personal' ? ref.ownerUid : null
  return JSON.stringify([ref.source, owner, ref.packageId, ref.versionId])
}

const personalAssetKey = (ref: AppearanceRef, payloadId: string): string => {
  const value = `${personalKey(ref)}/${payloadId}`
  let hash = 0xcbf29ce484222325n
  for (const character of value) {
    hash ^= BigInt(character.codePointAt(0) ?? 0)
    hash = BigInt.asUintN(64, hash * 0x100000001b3n)
  }
  return `personal-${hash.toString(16).padStart(16, '0')}`
}

export { personalKey, personalAssetKey, appearanceKey }
