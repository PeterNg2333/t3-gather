import { BALL, TABLE } from '@/plugins/games/billiards/model/constants.ts'

const CANVAS = {
  width: 1840,
  height: 1040,
  originX: 120,
  originY: 920,
  pxPerMeter: 1600 / TABLE.width,
  railPx: 120,
  cushionPx: 26,
} as const

const BALL_COLORS: Readonly<Record<number, string>> = {
  0: '#f7f3e8',
  1: '#f2b51f',
  2: '#2153c4',
  3: '#d4352b',
  4: '#5b3696',
  5: '#ee7417',
  6: '#17824a',
  7: '#7c2619',
  8: '#141414',
}

const TABLE_COLORS = {
  felt: '#1f7a64',
  feltShade: 'rgba(0, 0, 0, 0.22)',
  cushion: '#176352',
  rail: '#6b3d22',
  railShade: '#3e2213',
  pocket: '#070707',
  pocketRim: '#2b2b2b',
  diamond: '#f1e4bf',
  shadow: 'rgba(0, 0, 0, 0.35)',
} as const

const OVERLAY_COLORS = {
  cuePath: 'rgba(255, 255, 255, 0.9)',
  cueAfterPath: 'rgba(98, 212, 255, 0.92)',
  objectPath: 'rgba(255, 236, 160, 0.92)',
  otherPath: 'rgba(170, 220, 255, 0.75)',
  ghost: 'rgba(255, 255, 255, 0.85)',
  ghostIllegal: 'rgba(255, 102, 102, 0.92)',
  lowestRing: 'rgba(242, 201, 76, 0.85)',
  kitchenFill: 'rgba(127, 214, 183, 0.12)',
  kitchenLine: 'rgba(127, 214, 183, 0.55)',
  pocketCall: 'rgba(242, 201, 76, 0.65)',
  pocketCalled: 'rgba(92, 232, 178, 0.95)',
  placementOk: 'rgba(127, 214, 183, 0.85)',
  placementBad: 'rgba(255, 90, 90, 0.85)',
  pullBadgeBg: 'rgba(19, 33, 29, 0.88)',
  pullBadgeText: '#f2c94c',
  pullCancelText: '#ff9c9c',
  cueWood: '#d9b27c',
  cueButt: '#3a2416',
  cueTip: '#4a7ac9',
} as const

const LIGHT = { x: -0.38, y: 0.5, z: 0.78, ambient: 0.36, diffuse: 0.64, shine: 48, gloss: 0.55 }

const BALL_MARKS = {
  numberCap: 0.86,
  stripeHalfWidth: 0.52,
  numberFont: 0.36,
  numberMinFacing: 0.25,
  shadowOffset: 4,
  heightScale: 5,
} as const

const PLAYBACK = { fps: 60, cueLength: 900, cueGap: 14, maxPull: 135, cueWidth: 14 } as const

const POWER = {
  exponent: 1.6,
  defaultPercent: 45,
  minPercent: 1,
  maxPercent: 100,
  cancelThreshold: 5,
  stepPercent: 5,
  maxPullMeters: 0.42,
} as const

const AIM_TUNING = {
  dragThresholdPx: 5,
  fineScale: 0.22,
  panRadiansPerPx: 0.0028,
  finePanRadiansPerPx: 0.0006,
  buttonNudgeRadians: 0.006,
  fineButtonNudgeRadians: 0.0018,
  holdRepeatMs: 45,
  cueBallHandleRadius: BALL.radius * 4.2,
  cueDeadzoneMeters: BALL.radius * 1.6,
  cueGrabMinBack: BALL.radius * 1.6,
  cueGrabMaxBack: 1.45,
  cueGrabHalfWidth: BALL.radius * 3,
  tapBallRadius: BALL.radius * 2.4,
  tapPocketRadius: TABLE.sidePocketRadius * 1.8,
} as const

const TABLE_3D = {
  railWidth: 0.13,
  railHeight: 0.044,
  cushionHeight: 0.036,
  apronDrop: -0.1,
  railInset: TABLE.cornerThroat,
  cornerCasting: 0.075,
  sideCasting: 0.125,
  pocketRimWidth: 0.012,
  pocketArcSteps: 28,
  pocketClipLevels: 5,
  noseRatio: 0.55,
  diamondInset: 0.09,
  longDiamonds: [1, 2, 3, 5, 6, 7] as readonly number[],
  shortDiamonds: [1, 2, 3] as readonly number[],
} as const

const TABLE_3D_COLORS = {
  well: '#030303',
  feltLip: '#0f4a3b',
  linerTop: '#3b2619',
  linerBands: [
    { bottom: -0.02, top: 0, fill: '#2a1a11' },
    { bottom: -0.045, top: -0.02, fill: '#1b110b' },
    { bottom: -0.075, top: -0.045, fill: '#0f0a07' },
  ],
  leather: '#2b1b12',
  leatherEdge: '#4d3424',
  brass: '#b8923f',
  brassEdge: '#7a5d22',
  wood: '#7a4526',
  woodEdge: '#3d2111',
  apron: '#2f1a0e',
  cushionTop: '#1c7a63',
  cushionFace: '#176552',
  cushionUnder: '#0d4034',
} as const

const CUE_FADE = { amount: 0.68, fullAtDegrees: 30 } as const

const POCKET_DROP = { seconds: 0.24, shade: 0.8 } as const

const FINE_AIM_RADIANS = AIM_TUNING.fineButtonNudgeRadians

export {
  AIM_TUNING,
  BALL_COLORS,
  BALL_MARKS,
  CANVAS,
  CUE_FADE,
  FINE_AIM_RADIANS,
  LIGHT,
  OVERLAY_COLORS,
  PLAYBACK,
  POCKET_DROP,
  POWER,
  TABLE_3D,
  TABLE_3D_COLORS,
  TABLE_COLORS,
}
