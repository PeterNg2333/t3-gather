import type {
  DeskSignPresetId,
  KudosBadgeId,
  LunchCategory,
  OfficeSnapshot,
  PomodoroStatus,
  RouletteItem,
  RouletteMode,
} from '@/shared/data/office.dto.ts'
import type { Readable, Uid } from '@/shared/types.ts'

interface StartPollInput {
  question: string
  optionA: string
  optionB: string
  durationMs: number
}

interface SaveLunchPlaceInput {
  id?: string
  name: string
  category: LunchCategory
  openRiceUrl?: string
  mapsUrl?: string
}

interface SpinRouletteInput {
  mode: RouletteMode
  items: readonly RouletteItem[]
}

interface SetPomodoroInput {
  status: PomodoroStatus
  durationMs: number
  completedCount: number
}

interface SendKudosInput {
  toUid: Uid
  badge: KudosBadgeId
  message: string
}

interface OfficePort {
  readonly snapshot: Readable<OfficeSnapshot>
  start(): void
  stop(): Promise<void>
  startPoll(input: StartPollInput): Promise<void>
  clearPoll(): Promise<void>
  spinRoulette(input: SpinRouletteInput): Promise<void>
  saveLunchPlace(input: SaveLunchPlaceInput): Promise<void>
  removeLunchPlace(placeId: string): Promise<void>
  ringBell(message: string): Promise<boolean>
  clapBell(bellId: string): Promise<void>
  setPomodoro(input: SetPomodoroInput): Promise<void>
  claimPomodoroSeat(seatIndex: number): Promise<void>
  leavePomodoroSeat(): Promise<void>
  setDeskSign(presetId: DeskSignPresetId, label?: string): Promise<void>
  clearDeskSign(): Promise<void>
  sendKudos(input: SendKudosInput): Promise<void>
}

export type {
  OfficePort,
  SaveLunchPlaceInput,
  SendKudosInput,
  SetPomodoroInput,
  SpinRouletteInput,
  StartPollInput,
}
