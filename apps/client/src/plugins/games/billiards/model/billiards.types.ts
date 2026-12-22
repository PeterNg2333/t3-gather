interface BallState {
  id: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  wx: number
  wy: number
  wz: number
  pocketed: boolean
}

interface CompactBall {
  id: number
  x: number
  y: number
  pocketed: boolean
}

interface SpinTip {
  side: number
  vertical: number
}

interface Shot {
  dirX: number
  dirY: number
  speed: number
  side: number
  vertical: number
  elevation?: number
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
type GameVariant = '8-ball' | '9-ball' | '6-ball'
type TableDifficulty = 'casual' | 'club' | 'pro'
type FoulZone = 'anywhere' | 'kitchen'
type EightBallRule = 'open' | 'call-pocket'
type RaceTarget = 1 | 2 | 3

interface MatchRules {
  variant: GameVariant
  difficulty: TableDifficulty
  maxAssist: AssistLevel
  foulZone: FoulZone
  eightBallRule: EightBallRule
  raceTo: RaceTarget
}

interface CueClearance {
  minElevation: number
  blockingBallId: number | null
  nearRail: boolean
  bridgeActive: boolean
  reason: string | null
}

interface PathPoint {
  x: number
  y: number
  z?: number
}

interface BallPath {
  ball: number
  points: PathPoint[]
}

interface Prediction {
  paths: BallPath[]
  ghost: PathPoint | null
  firstHit: number | null
  cueAfter?: PathPoint[]
  objectStub?: [PathPoint, PathPoint] | null
}

export type {
  AssistLevel,
  BallPath,
  BallState,
  CompactBall,
  CueClearance,
  EightBallRule,
  FoulZone,
  GameVariant,
  MatchRules,
  PathPoint,
  Pocket,
  Prediction,
  RaceTarget,
  Segment,
  Shot,
  ShotResult,
  SimEvent,
  SpinTip,
  TableDifficulty,
}
