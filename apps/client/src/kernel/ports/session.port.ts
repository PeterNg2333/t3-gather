import type { ContentStore } from '@/kernel/ports/content.port.ts'
import type { DataPort } from '@/kernel/ports/data.port.ts'
import type { PresencePort } from '@/kernel/ports/presence.port.ts'
import type { PersonalAppearancePort } from '@/kernel/ports/personal-appearance.port.ts'
import type { RelayPort } from '@/kernel/ports/relay.port.ts'
import type { User } from '@/shared/types.ts'

interface SessionPort {
  me: User
  data: DataPort
  presence: PresencePort
  personalAppearance?: PersonalAppearancePort
  relay?: RelayPort
  content?: ContentStore
}

export type { SessionPort }
