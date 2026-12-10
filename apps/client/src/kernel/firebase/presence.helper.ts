import {
  onChildAdded,
  onChildChanged,
  ref,
  type Database,
  type DataSnapshot,
} from 'firebase/database'
import type * as z from 'zod/mini'
import type { TabActivity } from '@/kernel/firebase/types.ts'
import type { Roster, RosterEntry } from '@/kernel/ports/presence.port.ts'
import {
  UserRosterSchema,
  UserStatusSchema,
  type PresenceLocation,
  type RosterLocation,
} from '@/shared/data/presence.dto.ts'
import {
  InteractionSessionSchema,
  type InteractionSession,
} from '@/shared/lobby/object-interaction.dto.ts'
import type { Dispose, PositionSample, Uid } from '@/shared/types.ts'

const buildRoster = (value: unknown, compact = false): Roster => {
  if (typeof value !== 'object' || value === null) {
    return {}
  }
  return Object.fromEntries(
    Object.entries(value).flatMap(([uid, raw]) => {
      const parsed = (compact ? UserRosterSchema : UserStatusSchema).safeParse(raw)
      if (!parsed.success) {
        return []
      }
      const sessions = Object.values(parsed.data.sessions ?? {}).sort(
        (first, second) => second.lastSeen - first.lastSeen,
      )
      const lastSeen = Math.max(parsed.data.lastSeen ?? 0, sessions[0]?.lastSeen ?? 0)
      const entry: RosterEntry = {
        uid,
        online: sessions.length > 0,
        sessionCount: sessions.length,
        location: sessions[0]?.location ?? null,
        lastSeen: lastSeen > 0 ? lastSeen : null,
        t3Active: sessions.some((session) => session.t3Active === true),
      }
      return [[uid, entry]]
    }),
  )
}

const coarseLocation = (location: PresenceLocation): RosterLocation =>
  location.area === 'lobby'
    ? { area: 'lobby' }
    : { area: 'game', gameId: location.gameId, roomId: location.roomId }

const buildCompactRoster = (value: unknown): Roster => buildRoster(value, true)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const liveInteractions = (value: unknown, now: number): Record<string, InteractionSession> => {
  const sessions: Record<string, InteractionSession> = {}
  if (!isRecord(value)) return sessions
  for (const [objectId, rawAnchors] of Object.entries(value)) {
    if (!isRecord(rawAnchors)) continue
    for (const [anchorId, rawSession] of Object.entries(rawAnchors)) {
      const parsed = InteractionSessionSchema.safeParse(rawSession)
      if (parsed.success && parsed.data.leaseExpiresAt > now)
        sessions[`${objectId}/${anchorId}`] = parsed.data
    }
  }
  return sessions
}

const quantizeSample = (sample: PositionSample, serverNowMs: number): PositionSample => ({
  x: Math.round(sample.x),
  y: Math.round(sample.y),
  f: sample.f,
  m: sample.m,
  t: Math.round(serverNowMs),
  ...(!sample.m && sample.action ? { action: sample.action } : {}),
  ...(sample.mount ? { mount: sample.mount } : {}),
  ...(sample.arena ? { arena: sample.arena } : {}),
})

const isSameMotion = (first: PositionSample, second: PositionSample): boolean =>
  first.x === second.x &&
  first.y === second.y &&
  first.f === second.f &&
  first.m === second.m &&
  first.action === second.action &&
  first.mount === second.mount &&
  first.arena?.hp === second.arena?.hp &&
  first.arena?.maxHp === second.arena?.maxHp

const createDocumentTabActivity = (target: Document): TabActivity => ({
  isActive: () => target.visibilityState === 'visible',
  onChange: (listener) => {
    const handleChange = () => listener(target.visibilityState === 'visible')
    target.addEventListener('visibilitychange', handleChange)
    return () => target.removeEventListener('visibilitychange', handleChange)
  },
})

interface FreshChildren<TValue extends { t: number }> {
  database: Database
  path: string
  schema: z.ZodMiniType<TValue>
  selfUid: Uid
  now: () => number
  staleMs: number
}

const watchFreshChildren = <TValue extends { t: number }>(
  watch: FreshChildren<TValue>,
  receive: (uid: Uid, value: TValue) => void,
): Dispose => {
  const children = ref(watch.database, watch.path)
  const forward = (snapshot: DataSnapshot) => {
    const parsed = watch.schema.safeParse(snapshot.val())
    const fresh = parsed.success && watch.now() - parsed.data.t < watch.staleMs
    if (snapshot.key !== null && snapshot.key !== watch.selfUid && fresh) {
      receive(snapshot.key, parsed.data)
    }
  }
  const stops = [onChildAdded(children, forward), onChildChanged(children, forward)]
  return () => stops.forEach((stop) => stop())
}

export {
  buildRoster,
  buildCompactRoster,
  coarseLocation,
  createDocumentTabActivity,
  isSameMotion,
  liveInteractions,
  quantizeSample,
  watchFreshChildren,
}
export type { FreshChildren }
