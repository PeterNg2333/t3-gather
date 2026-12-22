import type { BallState, FoulZone, GameVariant, MatchRules } from './billiards.types.ts'
import { CUE_BALL_ID, DEFAULT_RULES, EIGHT_BALL_ID } from './constants.ts'
import type { ShotOutcome } from './outcome.helper.ts'
import {
  canPlaceCueBallInZone,
  cloneBalls,
  headSpot,
  moneyBallOf,
  placeCueBall,
  rackForVariant,
  spotBall,
} from './rack.helper.ts'
import { POCKET_NAMES, RULE_TEXT } from './rules-text.catalog.ts'

type Group = 'solids' | 'stripes'
type GameMode = 'practice' | 'duel'
type Phase = 'aiming' | 'placing' | 'rack-over' | 'over'
type Seat = 0 | 1

interface PlayerSlot {
  name: string
  group: Group | null
}

interface GameState {
  mode: GameMode
  rules: MatchRules
  balls: BallState[]
  turn: Seat
  breaker: Seat
  players: [PlayerSlot, PlayerSlot]
  phase: Phase
  isBreak: boolean
  shots: number
  streak: number
  rackNumber: number
  rackWins: [number, number]
  foulZoneActive: FoulZone
  calledPocket: number | null
  winner: Seat | null
  message: string
}

const isRotation = (variant: GameVariant): boolean => variant !== '8-ball'

const mergeRules = (patch?: Partial<MatchRules>): MatchRules => ({
  ...DEFAULT_RULES,
  ...patch,
})

const groupOf = (id: number): Group | null => {
  if (id >= 1 && id <= 7) return 'solids'
  if (id >= 9 && id <= 15) return 'stripes'
  return null
}

const otherSeat = (seat: Seat): Seat => (seat === 0 ? 1 : 0)
const otherGroup = (group: Group): Group => (group === 'solids' ? 'stripes' : 'solids')

const groupCleared = (balls: readonly BallState[], group: Group): boolean =>
  balls.every((ball) => groupOf(ball.id) !== group || ball.pocketed)

const lowestRemainingBall = (balls: readonly BallState[]): number | null => {
  let lowest: number | null = null
  for (const ball of balls) {
    if (ball.id === CUE_BALL_ID || ball.pocketed) continue
    if (lowest === null || ball.id < lowest) lowest = ball.id
  }
  return lowest
}

const legalTargets = (state: GameState): ((id: number) => boolean) => {
  if (state.mode === 'practice') return (id) => id !== CUE_BALL_ID
  if (isRotation(state.rules.variant)) {
    const lowest = lowestRemainingBall(state.balls)
    return (id) => lowest !== null && id === lowest
  }
  const group = state.players[state.turn].group
  if (!group) return (id) => id !== EIGHT_BALL_ID
  if (groupCleared(state.balls, group)) return (id) => id === EIGHT_BALL_ID
  return (id) => groupOf(id) === group
}

const needsPocketCall = (state: GameState): boolean => {
  if (state.mode !== 'duel' || state.phase !== 'aiming') return false
  if (state.rules.variant !== '8-ball' || state.rules.eightBallRule !== 'call-pocket') return false
  if (state.isBreak) return false
  const group = state.players[state.turn].group
  return group !== null && groupCleared(state.balls, group)
}

const foulOf = (state: GameState, outcome: ShotOutcome): string | null => {
  if (outcome.cuePocketed) return RULE_TEXT.scratch
  if (outcome.offTable.length > 0) return RULE_TEXT.offTable
  if (outcome.firstHit === null) return RULE_TEXT.noHit
  if (state.mode === 'practice') return null
  if (!legalTargets(state)(outcome.firstHit)) {
    if (isRotation(state.rules.variant)) {
      const lowest = lowestRemainingBall(state.balls)
      if (lowest !== null) return RULE_TEXT.wrongLowest(lowest)
    }
    return RULE_TEXT.wrongFirst
  }
  if (!state.isBreak && !outcome.railAfterContact && outcome.pocketed.length === 0) {
    return RULE_TEXT.noRail
  }
  return null
}

const newGame = (
  mode: GameMode,
  names: readonly [string, string],
  rulePatch?: Partial<MatchRules>,
): GameState => {
  const rules = mergeRules(rulePatch)
  return {
    mode,
    rules,
    balls: rackForVariant(rules.variant),
    turn: 0,
    breaker: 0,
    players: [
      { name: names[0], group: null },
      { name: names[1], group: null },
    ],
    phase: 'aiming',
    isBreak: true,
    shots: 0,
    streak: 0,
    rackNumber: 1,
    rackWins: [0, 0],
    foulZoneActive: rules.foulZone,
    calledPocket: null,
    winner: null,
    message: RULE_TEXT.breakPrompt,
  }
}

const nextRack = (state: GameState): GameState => {
  if (state.phase !== 'rack-over') return state
  const breaker = otherSeat(state.breaker)
  return {
    ...state,
    balls: rackForVariant(state.rules.variant),
    turn: breaker,
    breaker,
    players: [
      { name: state.players[0].name, group: null },
      { name: state.players[1].name, group: null },
    ],
    phase: 'aiming',
    isBreak: true,
    streak: 0,
    rackNumber: state.rackNumber + 1,
    foulZoneActive: state.rules.foulZone,
    calledPocket: null,
    winner: null,
    message: RULE_TEXT.breakPrompt,
  }
}

const assignGroups = (state: GameState, outcome: ShotOutcome, foul: string | null): GameState => {
  if (state.mode === 'practice' || isRotation(state.rules.variant) || state.isBreak || foul) {
    return state
  }
  if (state.players[state.turn].group) return state
  const firstGroup = outcome.pocketed.map(groupOf).find((group) => group !== null)
  if (!firstGroup) return state
  const players: [PlayerSlot, PlayerSlot] = [{ ...state.players[0] }, { ...state.players[1] }]
  players[state.turn].group = firstGroup
  players[otherSeat(state.turn)].group = otherGroup(firstGroup)
  return { ...state, players }
}

const scoredForShooter = (state: GameState, outcome: ShotOutcome): boolean => {
  if (isRotation(state.rules.variant)) return outcome.pocketed.length > 0
  const group = state.players[state.turn].group
  const objects = outcome.pocketed.filter((id) => id !== EIGHT_BALL_ID)
  if (state.isBreak || !group) return objects.length > 0
  return objects.some((id) => groupOf(id) === group)
}

const concludeRack = (state: GameState, winner: Seat, singleRackMessage: string): GameState => {
  const wins: [number, number] = [state.rackWins[0], state.rackWins[1]]
  wins[winner] += 1
  const score = `${wins[0]}–${wins[1]}`
  const name = state.players[winner].name
  if (state.rules.raceTo <= 1) {
    return {
      ...state,
      rackWins: wins,
      phase: 'over',
      winner,
      calledPocket: null,
      message: singleRackMessage,
    }
  }
  if (wins[winner] >= state.rules.raceTo) {
    return {
      ...state,
      rackWins: wins,
      phase: 'over',
      winner,
      calledPocket: null,
      message: RULE_TEXT.matchWin(name, score),
    }
  }
  return {
    ...state,
    rackWins: wins,
    phase: 'rack-over',
    winner,
    calledPocket: null,
    message: RULE_TEXT.rackWin(name, score),
  }
}

const eightBallPocketValid = (
  before: GameState,
  pocketMap?: ReadonlyMap<number, number>,
): boolean => {
  if (before.rules.eightBallRule !== 'call-pocket') return true
  if (before.calledPocket === null) return false
  if (!pocketMap) return true
  return pocketMap.get(EIGHT_BALL_ID) === before.calledPocket
}

const finishEightBall = (
  state: GameState,
  before: GameState,
  foul: string | null,
  pocketMap?: ReadonlyMap<number, number>,
): GameState => {
  const group = before.players[before.turn].group
  const cleared = group !== null && groupCleared(before.balls, group)
  const pocketOk = eightBallPocketValid(before, pocketMap)
  const won = !foul && cleared && pocketOk
  const winner = won ? before.turn : otherSeat(before.turn)
  let message: string = RULE_TEXT.eightLoss
  if (won) message = RULE_TEXT.win(state.players[winner].name)
  else if (!foul && cleared && !pocketOk) message = RULE_TEXT.eightWrongPocket
  return concludeRack(state, winner, message)
}

const practiceAfter = (state: GameState, outcome: ShotOutcome, foul: string | null): GameState => {
  const left = state.balls.filter((ball) => ball.id !== CUE_BALL_ID && !ball.pocketed)
  if (left.length === 0) {
    return { ...state, phase: 'over', winner: 0, message: RULE_TEXT.cleared(state.shots) }
  }
  const streak = !foul && outcome.pocketed.length > 0 ? state.streak + outcome.pocketed.length : 0
  return {
    ...state,
    streak,
    phase: foul ? 'placing' : 'aiming',
    foulZoneActive: state.rules.foulZone,
    message: foul ?? RULE_TEXT.practiceNext(left.length),
  }
}

const duelAfter = (state: GameState, outcome: ShotOutcome, foul: string | null): GameState => {
  const keepsTurn = !foul && scoredForShooter(state, outcome)
  const turn = keepsTurn ? state.turn : otherSeat(state.turn)
  const streak = keepsTurn ? state.streak + outcome.pocketed.length : 0
  const name = state.players[turn].name
  if (foul) {
    return {
      ...state,
      turn,
      streak: 0,
      phase: 'placing',
      foulZoneActive: state.rules.foulZone,
      calledPocket: null,
      message: RULE_TEXT.foul(foul, name, state.rules.foulZone),
    }
  }
  const nextState: GameState = {
    ...state,
    turn,
    streak,
    phase: 'aiming',
    calledPocket: null,
    message: RULE_TEXT.next(name, keepsTurn),
  }
  if (needsPocketCall(nextState)) {
    return { ...nextState, message: RULE_TEXT.callPrompt(name) }
  }
  return nextState
}

const spotAll = (balls: BallState[], ids: readonly number[]): BallState[] =>
  ids.reduce((current, id) => spotBall(current, id), balls)

const resolveSpottedBalls = (
  balls: BallState[],
  before: GameState,
  outcome: ShotOutcome,
  foul: string | null,
): BallState[] => {
  if (isRotation(before.rules.variant)) {
    const money = moneyBallOf(before.rules.variant)
    if (foul && outcome.pocketed.includes(money)) return spotBall(balls, money)
    return balls
  }
  if (before.isBreak && outcome.pocketed.includes(EIGHT_BALL_ID)) {
    return spotBall(balls, EIGHT_BALL_ID)
  }
  return balls
}

const applyShot = (
  before: GameState,
  finalBalls: readonly BallState[],
  outcome: ShotOutcome,
  pocketMap?: ReadonlyMap<number, number>,
): GameState => {
  if (before.phase !== 'aiming') return before
  const foul = foulOf(before, outcome)
  const balls = resolveSpottedBalls(
    spotAll(cloneBalls(finalBalls), outcome.offTable),
    before,
    outcome,
    foul,
  )
  const moved: GameState = { ...before, balls, shots: before.shots + 1 }
  if (before.mode === 'duel' && isRotation(before.rules.variant)) {
    const money = moneyBallOf(before.rules.variant)
    if (!foul && outcome.pocketed.includes(money)) {
      const winner = before.turn
      return concludeRack(
        { ...moved, isBreak: false },
        winner,
        RULE_TEXT.winMoney(moved.players[winner].name, money),
      )
    }
    return { ...duelAfter(moved, outcome, foul), isBreak: false }
  }
  const grouped = assignGroups(moved, outcome, foul)
  const eightDown =
    !before.isBreak && [...outcome.pocketed, ...outcome.offTable].includes(EIGHT_BALL_ID)
  if (before.mode === 'duel' && eightDown) {
    return finishEightBall({ ...grouped, isBreak: false }, before, foul, pocketMap)
  }
  const next =
    before.mode === 'practice'
      ? practiceAfter(grouped, outcome, foul)
      : duelAfter(grouped, outcome, foul)
  return { ...next, isBreak: false }
}

const callPocket = (state: GameState, pocketId: number): GameState => {
  if (!needsPocketCall(state)) return state
  if (pocketId < 0 || pocketId >= POCKET_NAMES.length) return state
  return {
    ...state,
    calledPocket: pocketId,
    message: RULE_TEXT.pocketCalled(POCKET_NAMES[pocketId]),
  }
}

const placeCue = (state: GameState, x: number, y: number): GameState => {
  if (state.phase !== 'placing') return state
  if (!canPlaceCueBallInZone(state.balls, x, y, state.foulZoneActive)) return state
  const placed: GameState = {
    ...state,
    balls: placeCueBall(state.balls, x, y),
    phase: 'aiming',
  }
  if (needsPocketCall(placed)) {
    return { ...placed, message: RULE_TEXT.callPrompt(placed.players[placed.turn].name) }
  }
  return placed
}

const defaultCueSpot = (state: GameState): { x: number; y: number } | null => {
  const spot = headSpot()
  return canPlaceCueBallInZone(state.balls, spot.x, spot.y, state.foulZoneActive) ? spot : null
}

export {
  applyShot,
  callPocket,
  defaultCueSpot,
  groupCleared,
  groupOf,
  isRotation,
  legalTargets,
  lowestRemainingBall,
  needsPocketCall,
  newGame,
  nextRack,
  placeCue,
}
export type { GameMode, GameState, Group, Phase, PlayerSlot, Seat }
