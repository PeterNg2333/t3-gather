import type { DataPort } from '@/kernel/ports/data.port.ts'
import type { PresencePort } from '@/kernel/ports/presence.port.ts'
import type { User } from '@/shared/types.ts'

interface SessionPort {
  me: User
  data: DataPort
  presence: PresencePort
}

export type { SessionPort }
