import type { AppearanceManifest, AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'
import type { PersonalAppearanceReader } from '@/shared/assets/personal-appearance.reader.ts'

interface PersonalPayloadInput {
  id: string
  blob: Blob
}

interface LegacyAppearanceExpectation {
  assetId?: string
  customImageUrl?: string
}

type PersonalAppearanceRef = Extract<AppearanceRef, { source: 'personal' }>

interface PersonalAppearancePort extends PersonalAppearanceReader {
  active(): Promise<{ ref: PersonalAppearanceRef; manifest: AppearanceManifest } | null>
  publish(
    manifest: AppearanceManifest,
    payloads: readonly PersonalPayloadInput[],
    expectedLegacy?: LegacyAppearanceExpectation,
  ): Promise<AppearanceRef>
  cacheEnabled(): boolean
  setCacheEnabled(enabled: boolean): Promise<void>
  clearCache(): Promise<void>
  cacheUsageBytes(): Promise<number | null>
  setUseExtraFrames(enabled: boolean): void
  clear(): Promise<void>
}

export type { LegacyAppearanceExpectation, PersonalAppearancePort, PersonalPayloadInput }
