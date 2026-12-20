import type {
  AssistLevel,
  BallPath,
  BallState,
  PathPoint,
  Prediction,
  Shot,
  ShotResult,
  SimEvent,
} from './billiards.types.ts'
import { CUE_BALL_ID, SIMULATION } from './constants.ts'
import { FRAME_STRIDE, simulateShot } from './simulate.helper.ts'

const MIN_POINT_GAP = 0.002
const EMPTY_PREDICTION: Prediction = { paths: [], ghost: null, firstHit: null }

type BallEvent = Extract<SimEvent, { kind: 'ball' }>

const firstCueContact = (events: readonly SimEvent[]): BallEvent | null => {
  for (const event of events) {
    if (event.kind === 'ball' && (event.a === CUE_BALL_ID || event.b === CUE_BALL_ID)) return event
  }
  return null
}

const farEnough = (previous: PathPoint | undefined, point: PathPoint): boolean =>
  !previous || Math.abs(previous.x - point.x) + Math.abs(previous.y - point.y) > MIN_POINT_GAP

const ghostOf = (contact: BallEvent): PathPoint =>
  contact.a === CUE_BALL_ID ? { x: contact.ax, y: contact.ay } : { x: contact.bx, y: contact.by }

const tracePath = (result: ShotResult, index: number, lastFrame: number): PathPoint[] => {
  const points: PathPoint[] = []
  const end = Math.min(lastFrame, result.frames.length - 1)
  for (let frameIndex = 0; frameIndex <= end; frameIndex += 1) {
    const frame = result.frames[frameIndex]
    const offset = index * FRAME_STRIDE
    const point = { x: frame[offset], y: frame[offset + 1] }
    const dropped = frame[offset + 5] === 1
    if (dropped || frameIndex === end || farEnough(points.at(-1), point)) points.push(point)
    if (dropped) break
  }
  return points
}

const ballPath = (result: ShotResult, balls: readonly BallState[], id: number): BallPath => {
  const index = balls.findIndex((ball) => ball.id === id)
  return { ball: id, points: tracePath(result, index, result.frames.length - 1) }
}

const cueApproach = (
  result: ShotResult,
  balls: readonly BallState[],
  contact: BallEvent | null,
): BallPath => {
  const index = balls.findIndex((ball) => ball.id === CUE_BALL_ID)
  if (!contact) return { ball: CUE_BALL_ID, points: tracePath(result, index, Infinity) }
  const lastFrame = Math.floor(contact.step / SIMULATION.stepsPerFrame)
  const points = tracePath(result, index, lastFrame)
  points.push(ghostOf(contact))
  return { ball: CUE_BALL_ID, points }
}

const otherBall = (contact: BallEvent): number =>
  contact.a === CUE_BALL_ID ? contact.b : contact.a

const pathsForLevel = (
  level: AssistLevel,
  result: ShotResult,
  balls: readonly BallState[],
  contact: BallEvent | null,
): BallPath[] => {
  if (level === 1) return [cueApproach(result, balls, contact)]
  if (level === 2) {
    const cue = ballPath(result, balls, CUE_BALL_ID)
    return contact ? [cue, ballPath(result, balls, otherBall(contact))] : [cue]
  }
  return balls
    .filter((ball) => !ball.pocketed)
    .map((ball) => ballPath(result, balls, ball.id))
    .filter((path) => path.points.length > 1)
}

const predictShot = (balls: readonly BallState[], shot: Shot, level: AssistLevel): Prediction => {
  if (level === 0) return EMPTY_PREDICTION
  const result = simulateShot(balls, shot)
  const contact = firstCueContact(result.events)
  return {
    paths: pathsForLevel(level, result, balls, contact),
    ghost: contact ? ghostOf(contact) : null,
    firstHit: contact ? otherBall(contact) : null,
  }
}

export { firstCueContact, predictShot }
