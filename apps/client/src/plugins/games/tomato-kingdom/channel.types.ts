import type { PomodoroState, PomodoroStatus, Uid } from '@/kernel/sdk.ts'

type AmbientMode = 'off' | 'rain' | 'forest'

interface SeatedTeammate {
  uid: Uid
  displayName: string
  seatIndex: number
  tint?: string
  isSelf: boolean
  online: boolean
  inKingdom: boolean
}

interface SlackAlert {
  id: string
  uid: Uid
  displayName: string
  seatIndex: number
  message: string
  createdAt: number
  destination: string
}

interface TomatoUiState {
  pomodoro: PomodoroState | null
  status: PomodoroStatus
  remainingMs: number
  durationMs: number
  completedCount: number
  mySeatIndex: number | null
  seated: readonly SeatedTeammate[]
  ambientMode: AmbientMode
  slackAlerts: readonly SlackAlert[]
  synced: boolean
}

interface TomatoChannel {
  'tomato:state': TomatoUiState
  'tomato:request-sync': Record<string, never>
  'tomato:start-focus': { minutes: number }
  'tomato:start-break': { minutes: number }
  'tomato:stop': Record<string, never>
  'tomato:claim-seat': { seatIndex: number }
  'tomato:leave-seat': Record<string, never>
  'tomato:set-ambient': { mode: AmbientMode }
  'tomato:celebrate': { completedCount: number }
}

export type { AmbientMode, SeatedTeammate, SlackAlert, TomatoChannel, TomatoUiState }
