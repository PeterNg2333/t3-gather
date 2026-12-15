import * as z from 'zod/mini'
import { EpochMsSchema, UidSchema } from '@/shared/data/common.dto.ts'

const OFFICE_LIMITS = {
  questionMax: 80,
  optionMax: 32,
  pollDurationMinMs: 15_000,
  pollDurationMaxMs: 600_000,
  placeNameMax: 48,
  urlMax: 240,
  maxPlaces: 50,
  rouletteMinItems: 2,
  rouletteMaxItems: 12,
  rouletteLabelMax: 48,
  bellMessageMax: 60,
  bellCooldownMs: 10_000,
  pomodoroMaxDurationMs: 3_600_000,
  pomodoroSeatCount: 6,
  deskSignLabelMax: 24,
  kudosMessageMax: 80,
  maxKudosEntries: 30,
  crownDurationMs: 300_000,
} as const

const FOOT_VOTE_ZONES = {
  zoneA: { x: 20, y: 17, w: 3, h: 3 },
  zoneB: { x: 25, y: 17, w: 3, h: 3 },
} as const

const LUNCH_CATEGORIES = ['noodles', 'rice', 'drinks', 'cafe', 'other'] as const

const ROULETTE_MODES = ['lunch', 'team'] as const

const POMODORO_STATUSES = ['idle', 'focus', 'break'] as const

const DESK_SIGN_PRESETS = [
  { id: 'pr-review', emoji: '🔥', label: 'PR Review' },
  { id: 'rubber-duck', emoji: '🦆', label: 'Rubber Duck' },
  { id: 'coffee', emoji: '☕', label: 'Coffee Break' },
  { id: 'deep-work', emoji: '🎧', label: 'Deep Work' },
  { id: 'open-chat', emoji: '💬', label: 'Open to Chat' },
  { id: 'custom', emoji: '🪧', label: 'Custom' },
] as const

const DESK_SIGN_PRESET_IDS = [
  'pr-review',
  'rubber-duck',
  'coffee',
  'deep-work',
  'open-chat',
  'custom',
] as const

const KUDOS_BADGES = [
  { id: 'firefighter', emoji: '🚒', label: 'Firefighter' },
  { id: 'coffee', emoji: '☕', label: 'Coffee on Me' },
  { id: 'clutch', emoji: '🧠', label: 'Clutch Help' },
  { id: 'shipped', emoji: '🚀', label: 'Shipped Hero' },
] as const

const KUDOS_BADGE_IDS = ['firefighter', 'coffee', 'clutch', 'shipped'] as const

const SafeIdSchema = z.string().check(z.regex(/^[A-Za-z0-9_-]{1,64}$/))
const OpenRiceUrlSchema = z
  .string()
  .check(
    z.maxLength(OFFICE_LIMITS.urlMax),
    z.regex(/^https:\/\/([a-z0-9-]+\.)?openrice\.com(\/[^\s]*)?$/i),
  )
const GoogleMapsUrlSchema = z
  .string()
  .check(
    z.maxLength(OFFICE_LIMITS.urlMax),
    z.regex(/^https:\/\/((www\.|maps\.)?google\.com\/maps|maps\.app\.goo\.gl)(\/[^\s]*)?$/i),
  )

const LunchCategorySchema = z.enum(LUNCH_CATEGORIES)
const RouletteModeSchema = z.enum(ROULETTE_MODES)
const PomodoroStatusSchema = z.enum(POMODORO_STATUSES)
const DeskSignPresetSchema = z.enum(DESK_SIGN_PRESET_IDS)
const KudosBadgeSchema = z.enum(KUDOS_BADGE_IDS)

const OfficePollSchema = z.object({
  id: SafeIdSchema,
  question: z.string().check(z.minLength(1), z.maxLength(OFFICE_LIMITS.questionMax)),
  optionA: z.string().check(z.minLength(1), z.maxLength(OFFICE_LIMITS.optionMax)),
  optionB: z.string().check(z.minLength(1), z.maxLength(OFFICE_LIMITS.optionMax)),
  creatorUid: UidSchema,
  startedAt: EpochMsSchema,
  endsAt: EpochMsSchema,
})

const LunchPlaceSchema = z.object({
  id: SafeIdSchema,
  name: z.string().check(z.minLength(1), z.maxLength(OFFICE_LIMITS.placeNameMax)),
  category: LunchCategorySchema,
  openRiceUrl: z.optional(OpenRiceUrlSchema),
  mapsUrl: z.optional(GoogleMapsUrlSchema),
  addedBy: UidSchema,
  updatedAt: EpochMsSchema,
})

const RouletteItemSchema = z.object({
  id: SafeIdSchema,
  label: z.string().check(z.minLength(1), z.maxLength(OFFICE_LIMITS.rouletteLabelMax)),
  openRiceUrl: z.optional(OpenRiceUrlSchema),
  mapsUrl: z.optional(GoogleMapsUrlSchema),
  uid: z.optional(UidSchema),
})

const OfficeRouletteSchema = z.object({
  spinId: SafeIdSchema,
  mode: RouletteModeSchema,
  seed: z.int().check(z.gte(0), z.lte(2_147_483_647)),
  items: z
    .array(RouletteItemSchema)
    .check(
      z.minLength(OFFICE_LIMITS.rouletteMinItems),
      z.maxLength(OFFICE_LIMITS.rouletteMaxItems),
    ),
  winnerIndex: z.int().check(z.gte(0), z.lt(OFFICE_LIMITS.rouletteMaxItems)),
  spinnerUid: UidSchema,
  startedAt: EpochMsSchema,
})

const OfficeBellSchema = z.object({
  id: SafeIdSchema,
  ringerUid: UidSchema,
  message: z.string().check(z.maxLength(OFFICE_LIMITS.bellMessageMax)),
  rungAt: EpochMsSchema,
})

const BellClapSchema = z.object({
  bellId: SafeIdSchema,
  count: z.int().check(z.gte(1), z.lte(99)),
  updatedAt: EpochMsSchema,
})

const PomodoroStateSchema = z.object({
  status: PomodoroStatusSchema,
  durationMs: z.int().check(z.gte(0), z.lte(OFFICE_LIMITS.pomodoroMaxDurationMs)),
  startedAt: EpochMsSchema,
  endsAt: EpochMsSchema,
  starterUid: UidSchema,
  completedCount: z.int().check(z.gte(0), z.lte(99_999)),
})

const PomodoroSeatSchema = z.object({
  seatIndex: z.int().check(z.gte(0), z.lt(OFFICE_LIMITS.pomodoroSeatCount)),
  joinedAt: EpochMsSchema,
})

const DeskSignSchema = z.object({
  presetId: DeskSignPresetSchema,
  label: z.optional(z.string().check(z.maxLength(OFFICE_LIMITS.deskSignLabelMax))),
  updatedAt: EpochMsSchema,
})

const KudosEntrySchema = z.object({
  id: SafeIdSchema,
  fromUid: UidSchema,
  toUid: UidSchema,
  badge: KudosBadgeSchema,
  message: z.string().check(z.minLength(1), z.maxLength(OFFICE_LIMITS.kudosMessageMax)),
  createdAt: EpochMsSchema,
})

type LunchCategory = z.infer<typeof LunchCategorySchema>
type RouletteMode = z.infer<typeof RouletteModeSchema>
type PomodoroStatus = z.infer<typeof PomodoroStatusSchema>
type DeskSignPresetId = z.infer<typeof DeskSignPresetSchema>
type KudosBadgeId = z.infer<typeof KudosBadgeSchema>
type OfficePoll = z.infer<typeof OfficePollSchema>
type LunchPlace = z.infer<typeof LunchPlaceSchema>
type RouletteItem = z.infer<typeof RouletteItemSchema>
type OfficeRoulette = z.infer<typeof OfficeRouletteSchema>
type OfficeBell = z.infer<typeof OfficeBellSchema>
type BellClap = z.infer<typeof BellClapSchema>
type PomodoroState = z.infer<typeof PomodoroStateSchema>
type PomodoroSeat = z.infer<typeof PomodoroSeatSchema>
type DeskSign = z.infer<typeof DeskSignSchema>
type KudosEntry = z.infer<typeof KudosEntrySchema>

interface OfficeSnapshot {
  poll: OfficePoll | null
  roulette: OfficeRoulette | null
  lunchPlaces: readonly LunchPlace[]
  bell: OfficeBell | null
  bellClaps: Readonly<Record<string, BellClap>>
  pomodoro: PomodoroState | null
  pomodoroSeats: Readonly<Record<string, PomodoroSeat>>
  deskSigns: Readonly<Record<string, DeskSign>>
  kudos: readonly KudosEntry[]
}

const EMPTY_OFFICE_SNAPSHOT: OfficeSnapshot = {
  poll: null,
  roulette: null,
  lunchPlaces: [],
  bell: null,
  bellClaps: {},
  pomodoro: null,
  pomodoroSeats: {},
  deskSigns: {},
  kudos: [],
}

export {
  BellClapSchema,
  DESK_SIGN_PRESETS,
  DESK_SIGN_PRESET_IDS,
  DeskSignPresetSchema,
  DeskSignSchema,
  EMPTY_OFFICE_SNAPSHOT,
  FOOT_VOTE_ZONES,
  GoogleMapsUrlSchema,
  KUDOS_BADGES,
  KUDOS_BADGE_IDS,
  KudosBadgeSchema,
  KudosEntrySchema,
  LUNCH_CATEGORIES,
  LunchCategorySchema,
  LunchPlaceSchema,
  OFFICE_LIMITS,
  OfficeBellSchema,
  OfficePollSchema,
  OfficeRouletteSchema,
  OpenRiceUrlSchema,
  POMODORO_STATUSES,
  PomodoroSeatSchema,
  PomodoroStateSchema,
  PomodoroStatusSchema,
  ROULETTE_MODES,
  RouletteItemSchema,
  RouletteModeSchema,
}
export type {
  BellClap,
  DeskSign,
  DeskSignPresetId,
  KudosBadgeId,
  KudosEntry,
  LunchCategory,
  LunchPlace,
  OfficeBell,
  OfficePoll,
  OfficeRoulette,
  OfficeSnapshot,
  PomodoroSeat,
  PomodoroState,
  PomodoroStatus,
  RouletteItem,
  RouletteMode,
}
