import { ARENA } from './arena.helper.ts'

const REVIVE_MS = 900

interface ArenaTransition {
  phase: 'down' | 'revive'
  startedAt: number
}

interface ArenaFrame {
  phase: ArenaTransition['phase']
  elapsedMs: number
  seconds: number
  reduced: boolean
}

const arenaTransition = (
  previous: ArenaTransition | undefined,
  hp: number | undefined,
  at: number,
): ArenaTransition | undefined => {
  if (hp === undefined) return
  if (hp === 0) return previous?.phase === 'down' ? previous : { phase: 'down', startedAt: at }
  if (previous?.phase === 'down') return { phase: 'revive', startedAt: at }
  if (previous && at - previous.startedAt < REVIVE_MS) return previous
}

const arenaFrame = (
  transition: ArenaTransition | undefined,
  now: number,
  reduced: boolean,
): ArenaFrame | undefined => {
  if (!transition) return
  const elapsedMs = Math.max(0, now - transition.startedAt)
  if (transition.phase === 'revive') {
    if (elapsedMs >= REVIVE_MS) return
    return { phase: 'revive', elapsedMs, seconds: 0, reduced }
  }
  const seconds = Math.max(0, Math.ceil((ARENA.respawnMs - elapsedMs) / 1000))
  return { phase: 'down', elapsedMs, seconds, reduced }
}

const arenaFrameLabel = (frame: ArenaFrame): string => {
  if (frame.phase === 'revive') return 'Revived'
  return frame.seconds > 0 ? `KO · ${frame.seconds}s` : 'KO'
}

export { arenaFrame, arenaFrameLabel, arenaTransition, REVIVE_MS }
export type { ArenaFrame, ArenaTransition }
