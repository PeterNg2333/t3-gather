import {
  validateAppearanceManifest,
  type AppearanceManifest,
  type AppearanceRef,
} from './appearance-package.dto.ts'

const officialAppearanceKey = (manifest: Pick<AppearanceManifest, 'packageId' | 'versionId'>) =>
  `${manifest.packageId}/${manifest.versionId}`

const validOfficialAppearances = (
  catalog: Readonly<Record<string, AppearanceManifest>>,
): Readonly<Record<string, AppearanceManifest>> =>
  Object.fromEntries(
    Object.values(catalog)
      .filter(
        (manifest) =>
          manifest.source === 'official' && validateAppearanceManifest(manifest).length === 0,
      )
      .map((manifest) => [officialAppearanceKey(manifest), manifest]),
  )

const findOfficialAppearance = (
  catalog: Readonly<Record<string, AppearanceManifest>>,
  ref: AppearanceRef,
): AppearanceManifest | null =>
  ref.source === 'official' ? (catalog[officialAppearanceKey(ref)] ?? null) : null

export { findOfficialAppearance, officialAppearanceKey, validOfficialAppearances }
