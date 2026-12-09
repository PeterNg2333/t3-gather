import {
  AppearanceManifestSchema,
  validateAppearanceManifest,
  type AppearanceManifest,
  type AppearanceRef,
} from '@/shared/assets/appearance-package.dto.ts'
import type { versionState } from './personal-appearance-storage.ts'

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
  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(version.manifestJson)
  } catch {
    return null
  }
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

export { blobFromBytes, parsePersonalManifest, refKey }
