import type { AppearanceManifest, AppearanceRef } from './appearance-package.dto.ts'

interface PersonalAppearanceReader {
  manifest(ref: AppearanceRef): Promise<AppearanceManifest | null>
  payload(
    ref: AppearanceRef,
    payloadId: string,
    priority?: 'self' | 'visible' | 'gallery',
  ): Promise<Blob | null>
  useExtraFrames(): boolean
}

export type { PersonalAppearanceReader }
