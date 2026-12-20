interface BallState {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  wx: number
  wy: number
  wz: number
  pocketed: boolean
}

interface Shot {
  dirX: number
  dirY: number
  speed: number
  side: number
  vertical: number
}

interface Segment {
  ax: number
  ay: number
  bx: number
  by: number
}

interface Pocket {
  id: number
  x: number
  y: number
  radius: number
}

type SimEvent =
  | {
      kind: 'ball'
      step: number
      a: number
      b: number
      ax: number
      ay: number
      bx: number
      by: number
    }
  | { kind: 'cushion'; step: number; ball: number }
  | { kind: 'pocket'; step: number; ball: number; pocket: number }

interface ShotResult {
  final: BallState[]
  events: SimEvent[]
  frames: Float32Array[]
  steps: number
}

type AssistLevel = 0 | 1 | 2 | 3

interface PathPoint {
  x: number
  y: number
}

interface BallPath {
  ball: number
  points: PathPoint[]
}

interface Prediction {
  paths: BallPath[]
  ghost: PathPoint | null
  firstHit: number | null
}

export type {
  AssistLevel,
  BallPath,
  BallState,
  PathPoint,
  Pocket,
  Prediction,
  Segment,
  Shot,
  ShotResult,
  SimEvent,
}
