import { FIRESTORE_ERRORS, GAME_ROOMS } from '@/kernel/firebase/constants.ts'

type RoomBackoff = (attempt: number) => Promise<void>

interface RoomTurnAttempt {
  run(): Promise<void>
  wasOvertaken(): Promise<boolean>
}

class RoomBusyError extends Error {
  readonly code = GAME_ROOMS.busyErrorCode

  constructor(cause: unknown) {
    super(`The game room stayed busy for ${GAME_ROOMS.maxAttempts} attempts. Try again.`, {
      cause,
    })
    this.name = 'RoomBusyError'
  }
}

const isDenied = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === FIRESTORE_ERRORS.permissionDenied

const roomRetryDelayMs = (attempt: number, random: number): number => {
  const ceiling = Math.min(
    GAME_ROOMS.retryMaxDelayMs,
    GAME_ROOMS.retryBaseDelayMs * 2 ** Math.max(0, attempt - 1),
  )
  return Math.floor(Math.min(Math.max(random, 0), 1) * ceiling)
}

const jitteredBackoff: RoomBackoff = (attempt) =>
  new Promise((resolve) => setTimeout(resolve, roomRetryDelayMs(attempt, Math.random())))

const retryRoomTurn = async (
  start: () => RoomTurnAttempt,
  backoff: RoomBackoff = jitteredBackoff,
): Promise<void> => {
  for (let attempt = 1; ; attempt += 1) {
    const turn = start()
    try {
      return await turn.run()
    } catch (error) {
      if (!isDenied(error) || !(await turn.wasOvertaken())) throw error
      if (attempt >= GAME_ROOMS.maxAttempts) throw new RoomBusyError(error)
      await backoff(attempt)
    }
  }
}

export { RoomBusyError, retryRoomTurn, roomRetryDelayMs }
export type { RoomBackoff, RoomTurnAttempt }
