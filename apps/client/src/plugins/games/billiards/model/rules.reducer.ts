import type { BallState } from './billiards.types.ts'
import { CUE_BALL_ID, EIGHT_BALL_ID } from './constants.ts'
import type { ShotOutcome } from './outcome.helper.ts'
import {
  canPlaceCueBall,
  cloneBalls,
  headSpot,
  placeCueBall,
  rackEightBall,
  spotBall,
} from './rack.helper.ts'
import { RULE_TEXT } from './rules-text.catalog.ts'

type Group = 'solids' | 'stripes'
type GameMode = 'practice' | 'duel'
type Phase = 'aiming' | 'placing' | 'over'
type Seat = 0 | 1

interface PlayerSlot {
  name: string
  group: Group | null
}

interface GameState {
  mode: GameMode
  balls: BallState[]
  turn: Seat
  players: [PlayerSlot, PlayerSlot]
  phase: Phase
  isBreak: boolean
  shots: number
  winner: Seat | null
  message: string
}

const groupOf = (id: number): Group | null => {
  if (id >= 1 && id <= 7) return 'solids'
  if (id >= 9 && id <= 15) return 'stripes'
  return null
}

const otherSeat = (seat: Seat): Seat => (seat === 0 ? 1 : 0)
const otherGroup = (group: Group): Group => (group === 'solids' ? 'stripes' : 'solids')

const groupCleared = (balls: readonly BallState[], group: Group): boolean =>
  balls.every((ball) => groupOf(ball.id) !== group || ball.pocketed)

const legalTargets = (state: GameState): ((id: number) => boolean) => {
  const group = state.players[state.turn].group
  if (!group) return (id) => id !== EIGHT_BALL_ID
  if (groupCleared(state.balls, group)) return (id) => id === EIGHT_BALL_ID
  return (id) => groupOf(id) === group
}

const foulOf = (state: GameState, outcome: ShotOutcome): string | null => {
  if (outcome.cuePocketed) return RULE_TEXT.scratch
  if (outcome.firstHit === null) return RULE_TEXT.noHit
  if (state.mode === 'practice') return null
  if (!legalTargets(state)(outcome.firstHit)) return RULE_TEXT.wrongFirst
  if (!state.isBreak && !outcome.railAfterContact && outcome.pocketed.length === 0) {
    return RULE_TEXT.noRail
  }
  return null
}

const newGame = (mode: GameMode, names: readonly [string, string]): GameState => ({
  mode,
  balls: rackEightBall(),
  turn: 0,
  players: [
    { name: names[0], group: null },
    { name: names[1], group: null },
  ],
  phase: 'aiming',
  isBreak: true,
  shots: 0,
  winner: null,
  message: RULE_TEXT.breakPrompt,
})

const assignGroups = (state: GameState, outcome: ShotOutcome, foul: string | null): GameState => {
  if (state.mode === 'practice' || state.isBreak || foul) return state
  if (state.players[state.turn].group) return state
  const firstGroup = outcome.pocketed.map(groupOf).find((group) => group !== null)
  if (!firstGroup) return state
  const players: [PlayerSlot, PlayerSlot] = [{ ...state.players[0] }, { ...state.players[1] }]
  players[state.turn].group = firstGroup
  players[otherSeat(state.turn)].group = otherGroup(firstGroup)
  return { ...state, players }
}

const scoredForShooter = (state: GameState, outcome: ShotOutcome): boolean => {
  const group = state.players[state.turn].group
  const objects = outcome.pocketed.filter((id) => id !== EIGHT_BALL_ID)
  if (state.isBreak || !group) return objects.length > 0
  return objects.some((id) => groupOf(id) === group)
}

const finishEightBall = (state: GameState, before: GameState, foul: string | null): GameState => {
  const group = before.players[before.turn].group
  const won = !foul && group !== null && groupCleared(before.balls, group)
  const winner = won ? before.turn : otherSeat(before.turn)
  const message = won ? RULE_TEXT.win(state.players[winner].name) : RULE_TEXT.eightLoss
  return { ...state, phase: 'over', winner, message }
}

const practiceAfter = (state: GameState, foul: string | null): GameState => {
  const left = state.balls.filter((ball) => ball.id !== CUE_BALL_ID && !ball.pocketed)
  if (left.length === 0) {
    return { ...state, phase: 'over', winner: 0, message: RULE_TEXT.cleared(state.shots) }
  }
  return {
    ...state,
    phase: foul ? 'placing' : 'aiming',
    message: foul ?? RULE_TEXT.practiceNext(left.length),
  }
}

const duelAfter = (state: GameState, outcome: ShotOutcome, foul: string | null): GameState => {
  const keepsTurn = !foul && scoredForShooter(state, outcome)
  const turn = keepsTurn ? state.turn : otherSeat(state.turn)
  const name = state.players[turn].name
  if (foul) return { ...state, turn, phase: 'placing', message: RULE_TEXT.foul(foul, name) }
  return { ...state, turn, phase: 'aiming', message: RULE_TEXT.next(name, keepsTurn) }
}

const resolveEightOnBreak = (balls: BallState[], outcome: ShotOutcome, isBreak: boolean) =>
  isBreak && outcome.pocketed.includes(EIGHT_BALL_ID) ? spotBall(balls, EIGHT_BALL_ID) : balls

const applyShot = (
  before: GameState,
  finalBalls: readonly BallState[],
  outcome: ShotOutcome,
): GameState => {
  if (before.phase !== 'aiming') return before
  const foul = foulOf(before, outcome)
  const balls = resolveEightOnBreak(cloneBalls(finalBalls), outcome, before.isBreak)
  const moved: GameState = { ...before, balls, shots: before.shots + 1 }
  const grouped = assignGroups(moved, outcome, foul)
  const eightDown = !before.isBreak && outcome.pocketed.includes(EIGHT_BALL_ID)
  if (before.mode === 'duel' && eightDown) return finishEightBall(grouped, before, foul)
  const next =
    before.mode === 'practice' ? practiceAfter(grouped, foul) : duelAfter(grouped, outcome, foul)
  return { ...next, isBreak: false }
}

const placeCue = (state: GameState, x: number, y: number): GameState => {
  if (state.phase !== 'placing' || !canPlaceCueBall(state.balls, x, y)) return state
  return { ...state, balls: placeCueBall(state.balls, x, y), phase: 'aiming' }
}

const defaultCueSpot = (state: GameState): { x: number; y: number } | null => {
  const spot = headSpot()
  return canPlaceCueBall(state.balls, spot.x, spot.y) ? spot : null
}

export { applyShot, defaultCueSpot, groupOf, legalTargets, newGame, placeCue }
export type { GameMode, GameState, Group, Phase, PlayerSlot, Seat }
