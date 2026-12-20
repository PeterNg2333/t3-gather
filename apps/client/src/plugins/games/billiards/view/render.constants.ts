import { TABLE } from '@/plugins/games/billiards/model/constants.ts'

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
  objectPath: 'rgba(255, 236, 160, 0.9)',
  otherPath: 'rgba(170, 220, 255, 0.75)',
  ghost: 'rgba(255, 255, 255, 0.8)',
  placementOk: 'rgba(255, 255, 255, 0.6)',
  placementBad: 'rgba(255, 90, 90, 0.7)',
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
} as const

const PLAYBACK = { fps: 60, cueLength: 900, cueGap: 14, maxPull: 120, cueWidth: 14 } as const

const POWER = { exponent: 1.6, defaultPercent: 45 } as const

const FINE_AIM_RADIANS = 0.0025

export {
  BALL_COLORS,
  BALL_MARKS,
  CANVAS,
  FINE_AIM_RADIANS,
  LIGHT,
  OVERLAY_COLORS,
  PLAYBACK,
  POWER,
  TABLE_COLORS,
}
