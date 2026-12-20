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
} as const

const FRICTION = {
  gravity: 9.81,
  sliding: 0.2,
  rolling: 0.01,
  spinning: 0.444 * BALL.radius,
} as const

const COLLISION = {
  ballRestitution: 0.95,
  throwFrictionMin: 9.951e-3,
  throwFrictionRange: 0.108,
  throwFrictionDecay: 1.088,
  cushionRestitution: 0.85,
  cushionFriction: 0.2,
  cushionContactSin: 0.4,
  maxPairPasses: 8,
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

const ASSIST_LEVELS = [0, 1, 2, 3] as const

const CUE_BALL_ID = 0
const EIGHT_BALL_ID = 8

export {
  ASSIST_LEVELS,
  BALL,
  BILLIARDS_PLUGIN_ID,
  COLLISION,
  CUE,
  CUE_BALL_ID,
  EIGHT_BALL_ID,
  FRICTION,
  RACK,
  SIMULATION,
  TABLE,
}
