import type { ContentStore } from '@/kernel/ports/content.port.ts'
import type { DataPort } from '@/kernel/ports/data.port.ts'
import type { LivePort } from '@/kernel/ports/live.port.ts'
import type { OfficePort } from '@/kernel/ports/office.port.ts'
import type { PresencePort } from '@/kernel/ports/presence.port.ts'
import type { PersonalAppearancePort } from '@/kernel/ports/personal-appearance.port.ts'
import type { RelayPort } from '@/kernel/ports/relay.port.ts'
import type { User } from '@/shared/types.ts'

interface SessionPort {
  me: User
  needsSetup?: boolean
  completeSetup?(): void
  data: DataPort
  presence: PresencePort
  office?: OfficePort
  personalAppearance?: PersonalAppearancePort
  relay?: RelayPort
  content?: ContentStore
  live?: LivePort
}

export type { SessionPort }
