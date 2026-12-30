import type { ContentStore } from '@/kernel/ports/content.port.ts'
import type { DataPort } from '@/kernel/ports/data.port.ts'
import type { LivePort } from '@/kernel/ports/live.port.ts'
import type { PresencePort } from '@/kernel/ports/presence.port.ts'
import type { PersonalAppearancePort } from '@/kernel/ports/personal-appearance.port.ts'
import type { RelayPort } from '@/kernel/ports/relay.port.ts'
import type { User } from '@/shared/types.ts'

interface BridgeAuthExport {
  readonly uid: string
  readonly email: string
  readonly displayName: string
  readonly refreshToken: string
  readonly apiKey: string
  readonly databaseUrl: string
  readonly authEmulatorOrigin?: string
}

interface SessionPort {
  me: User
  needsSetup?: boolean
  completeSetup?(): void
  readBridgeAuth?(): BridgeAuthExport | null
  data: DataPort
  presence: PresencePort
  personalAppearance?: PersonalAppearancePort
  relay?: RelayPort
  content?: ContentStore
  live?: LivePort
}

export type { BridgeAuthExport, SessionPort }
