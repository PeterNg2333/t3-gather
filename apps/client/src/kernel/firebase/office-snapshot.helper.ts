import {
  BellClapSchema,
  DeskSignSchema,
  EMPTY_OFFICE_SNAPSHOT,
  KudosEntrySchema,
  LunchPlaceSchema,
  OFFICE_LIMITS,
  OfficeBellSchema,
  OfficePollSchema,
  OfficeRouletteSchema,
  PomodoroSeatSchema,
  PomodoroStateSchema,
  type OfficeSnapshot,
} from '@/shared/data/office.dto.ts'

interface SafeSchema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false }
}

interface ParsedOfficePayload {
  snapshot: OfficeSnapshot
  overflowKudosIds: readonly string[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const parseRecordMap = <T>(raw: unknown, schema: SafeSchema<T>): Record<string, T> => {
  if (!isRecord(raw)) return {}
  const result: Record<string, T> = {}
  for (const [key, item] of Object.entries(raw)) {
    const parsed = schema.safeParse(item)
    if (parsed.success) result[key] = parsed.data
  }
  return result
}

const parseSortedList = <T>(
  raw: unknown,
  schema: SafeSchema<T>,
  orderBy: (item: T) => number,
): T[] => {
  if (!isRecord(raw)) return []
  const items: T[] = []
  for (const item of Object.values(raw)) {
    const parsed = schema.safeParse(item)
    if (parsed.success) items.push(parsed.data)
  }
  return items.sort((first, second) => orderBy(second) - orderBy(first))
}

const parseOfficePayload = (raw: unknown): ParsedOfficePayload => {
  if (!isRecord(raw)) return { snapshot: EMPTY_OFFICE_SNAPSHOT, overflowKudosIds: [] }
  const poll = OfficePollSchema.safeParse(raw.poll)
  const roulette = OfficeRouletteSchema.safeParse(raw.roulette)
  const bell = OfficeBellSchema.safeParse(raw.bell)
  const pomodoro = PomodoroStateSchema.safeParse(raw.pomodoro)
  const lunchPlaces = parseSortedList(raw.lunchPlaces, LunchPlaceSchema, (item) => item.updatedAt)
  const allKudos = parseSortedList(raw.kudos, KudosEntrySchema, (item) => item.createdAt)

  return {
    snapshot: {
      poll: poll.success ? poll.data : null,
      roulette: roulette.success ? roulette.data : null,
      lunchPlaces: lunchPlaces.slice(0, OFFICE_LIMITS.maxPlaces),
      bell: bell.success ? bell.data : null,
      bellClaps: parseRecordMap(raw.bellClaps, BellClapSchema),
      pomodoro: pomodoro.success ? pomodoro.data : null,
      pomodoroSeats: parseRecordMap(raw.pomodoroSeats, PomodoroSeatSchema),
      deskSigns: parseRecordMap(raw.deskSigns, DeskSignSchema),
      kudos: allKudos.slice(0, OFFICE_LIMITS.maxKudosEntries),
    },
    overflowKudosIds: allKudos.slice(OFFICE_LIMITS.maxKudosEntries).map((entry) => entry.id),
  }
}

const parseOfficeSnapshot = (raw: unknown): OfficeSnapshot => parseOfficePayload(raw).snapshot

export { parseOfficePayload, parseOfficeSnapshot }
export type { ParsedOfficePayload }
