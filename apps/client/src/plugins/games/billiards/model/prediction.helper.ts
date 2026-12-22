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
import { CUE_BALL_ID, PREDICTION_PREVIEW, SIMULATION } from './constants.ts'
import { FRAME_STRIDE, simulateShot } from './simulate.helper.ts'

const MIN_POINT_GAP = 0.002
const EMPTY_PREDICTION: Prediction = {
  paths: [],
  ghost: null,
  firstHit: null,
  cueAfter: [],
  objectStub: null,
}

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

const objectOf = (contact: BallEvent): PathPoint =>
  contact.a === CUE_BALL_ID ? { x: contact.bx, y: contact.by } : { x: contact.ax, y: contact.ay }

const tracePath = (result: ShotResult, index: number, lastFrame: number): PathPoint[] => {
  const points: PathPoint[] = []
  const end = Math.min(lastFrame, result.frames.length - 1)
  for (let frameIndex = 0; frameIndex <= end; frameIndex += 1) {
    const frame = result.frames[frameIndex]
    const offset = index * FRAME_STRIDE
    const point = { x: frame[offset], y: frame[offset + 1], z: frame[offset + 6] }
    const dropped = frame[offset + 5] === 1
    if (dropped || frameIndex === end || farEnough(points.at(-1), point)) points.push(point)
    if (dropped) break
  }
  return points
}

const traceSegmentAfter = (
  result: ShotResult,
  index: number,
  startFrame: number,
  origin: PathPoint,
  maxDistance: number,
): PathPoint[] => {
  const points: PathPoint[] = [origin]
  let traveled = 0
  let previous = origin
  for (let frameIndex = startFrame + 1; frameIndex < result.frames.length; frameIndex += 1) {
    const frame = result.frames[frameIndex]
    const offset = index * FRAME_STRIDE
    const point = { x: frame[offset], y: frame[offset + 1], z: frame[offset + 6] }
    const stepDistance = Math.hypot(point.x - previous.x, point.y - previous.y)
    if (stepDistance > MIN_POINT_GAP) {
      traveled += stepDistance
      points.push(point)
      previous = point
    }
    if (frame[offset + 5] === 1 || traveled >= maxDistance) break
  }
  return points.length > 1 ? points : []
}

const buildObjectStub = (
  result: ShotResult,
  balls: readonly BallState[],
  contact: BallEvent,
): [PathPoint, PathPoint] | null => {
  const targetId = otherBall(contact)
  const index = balls.findIndex((ball) => ball.id === targetId)
  if (index < 0) return null
  const origin = objectOf(contact)
  const startFrame = Math.floor(contact.step / SIMULATION.stepsPerFrame)
  const sample = traceSegmentAfter(
    result,
    index,
    startFrame,
    origin,
    PREDICTION_PREVIEW.objectStubMeters,
  )
  const tip = sample.at(-1)
  if (!tip) return null
  const dx = tip.x - origin.x
  const dy = tip.y - origin.y
  const length = Math.hypot(dx, dy)
  if (length < MIN_POINT_GAP) return null
  const dist = Math.min(length, PREDICTION_PREVIEW.objectStubMeters)
  return [origin, { x: origin.x + (dx / length) * dist, y: origin.y + (dy / length) * dist }]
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

const predictShot = (
  balls: readonly BallState[],
  shot: Shot,
  level: AssistLevel,
  pocketScale = 1,
): Prediction => {
  if (level === 0) return EMPTY_PREDICTION
  const result = simulateShot(balls, shot, { recordFrames: true, pocketScale })
  const contact = firstCueContact(result.events)
  const cueIndex = balls.findIndex((ball) => ball.id === CUE_BALL_ID)
  const contactFrame = contact ? Math.floor(contact.step / SIMULATION.stepsPerFrame) : 0
  const cueAfter =
    level === 1 && contact && cueIndex >= 0
      ? traceSegmentAfter(
          result,
          cueIndex,
          contactFrame,
          ghostOf(contact),
          PREDICTION_PREVIEW.postImpactMeters,
        )
      : []
  const objectStub = level === 1 && contact ? buildObjectStub(result, balls, contact) : null
  return {
    paths: pathsForLevel(level, result, balls, contact),
    ghost: contact ? ghostOf(contact) : null,
    firstHit: contact ? otherBall(contact) : null,
    cueAfter,
    objectStub,
  }
}

export { firstCueContact, predictShot }
