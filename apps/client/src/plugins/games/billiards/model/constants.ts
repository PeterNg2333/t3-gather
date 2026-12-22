const BILLIARDS_PLUGIN_ID = 'billiards'

const BALL = {
  radius: 0.028575,
  mass: 0.17,
} as const

const CUE = {
  mass: 0.54,
  tipRestitution: 0.75,
  maxSpeed: 7,
  maxTipOffset: 0.6,
  squirtPerOffset: 0.06,
  maxElevationDeg: 45,
} as const

const FRICTION = {
  gravity: 9.81,
  sliding: 0.2,
  rolling: 0.0115,
  napExtraRolling: 0.016,
  napSpeedThreshold: 0.24,
  airDrag: 0.0035,
  spinning: 0.444 * BALL.radius,
} as const

const COLLISION = {
  ballRestitution: 0.95,
  throwFrictionMin: 9.951e-3,
  throwFrictionRange: 0.108,
  throwFrictionDecay: 1.088,
  cushionRestitution: 0.81,
  cushionFriction: 0.22,
  cushionContactSin: 0.4,
  maxPairPasses: 8,
} as const

const FLIGHT = {
  clothRestitution: 0.5,
  minBounceSpeed: 0.22,
  railTop: 0.04,
  railWidth: 0.13,
  floorDrop: 0.3,
} as const

const JUMP_SHOT = {
  presetElevation: 40,
  presetPercent: 62,
  minShownMeters: 0.01,
} as const

const TABLE = {
  width: 2.54,
  height: 1.27,
  cornerJaw: 0.0826,
  cornerThroat: 0.045,
  cornerPocketRadius: 0.0635,
  sideJaw: 0.0778,
  sideThroatX: 0.055,
  sideThroatY: 0.05,
  sidePocketRadius: 0.07,
  sidePocketDrop: 0.0127,
} as const

const SIMULATION = {
  stepSeconds: 1 / 960,
  stepsPerFrame: 16,
  maxSeconds: 40,
  restSpeed: 1e-3,
  restSpin: 0.05,
  slipEpsilon: 1e-6,
} as const

const RACK = {
  gap: 0.0001,
  footSpotRatio: 0.75,
  headStringRatio: 0.25,
  rows: 5,
} as const

const PREDICTION_PREVIEW = {
  postImpactMeters: 0.36,
  objectStubMeters: 0.2,
} as const

const OBSTRUCTION = {
  ballCheckDistance: 0.72,
  ballLateralFactor: 2.15,
  railClearanceMeters: 0.14,
  bridgeReachMeters: 0.52,
  bridgeBackRailMeters: 0.9,
  minRailElevation: 4,
  maxRailElevation: 18,
} as const

const DIFFICULTY_POCKET_SCALE = {
  casual: 1,
  club: 0.92,
  pro: 0.82,
} as const

const ASSIST_LEVELS = [0, 1, 2, 3] as const
const GAME_VARIANTS = ['8-ball', '9-ball', '6-ball'] as const
const FOUL_ZONES = ['anywhere', 'kitchen'] as const
const EIGHT_BALL_RULES = ['open', 'call-pocket'] as const
const DIFFICULTIES = ['casual', 'club', 'pro'] as const
const RACE_TARGETS = [1, 2, 3] as const
const ONLINE_TABLE_IDS = ['table-1', 'table-2', 'table-3', 'table-4'] as const

const DEFAULT_RULES = {
  variant: '8-ball',
  difficulty: 'club',
  maxAssist: 3,
  foulZone: 'anywhere',
  eightBallRule: 'open',
  raceTo: 1,
} as const

const SPIN_LIMITS = {
  axisPreset: 0.48,
  diagonalPreset: 0.36,
  deadzone: 0.06,
} as const

const ROOM_DOC = {
  schemaVersion: 1,
  defaultRoomId: 'table-1',
  maxPlayerName: 40,
  maxMessage: 160,
  maxBalls: 16,
  maxPocketId: 5,
} as const

const CUE_BALL_ID = 0
const SIX_BALL_ID = 6
const EIGHT_BALL_ID = 8
const NINE_BALL_ID = 9

export {
  ASSIST_LEVELS,
  BALL,
  BILLIARDS_PLUGIN_ID,
  COLLISION,
  CUE,
  CUE_BALL_ID,
  DEFAULT_RULES,
  DIFFICULTIES,
  DIFFICULTY_POCKET_SCALE,
  EIGHT_BALL_ID,
  EIGHT_BALL_RULES,
  FLIGHT,
  FOUL_ZONES,
  FRICTION,
  GAME_VARIANTS,
  JUMP_SHOT,
  NINE_BALL_ID,
  OBSTRUCTION,
  ONLINE_TABLE_IDS,
  PREDICTION_PREVIEW,
  RACE_TARGETS,
  RACK,
  ROOM_DOC,
  SIMULATION,
  SIX_BALL_ID,
  SPIN_LIMITS,
  TABLE,
}
