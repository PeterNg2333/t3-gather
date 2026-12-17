const PHASER_CONSTANTS = {
  filterNearest: 1,
  defaultAnimationRepeat: -1,
  tintMultiply: 0,
  tintFill: 1,
} as const

const WALK_CYCLE_FRAMES = [0, 1, 0, 2] as const

const LOBBY_AMBIENT_CONFIG = {
  textures: {
    mote: 'lobby:ambient-mote',
    glow: 'lobby:ambient-glow',
  },
  meadowFloor: 'floor-grass',
  canopySpeed: 0.0014,
  canopyAngle: 0.02,
  rustlePoolSize: 16,
  rustleLifeMs: 520,
  breezeCount: 32,
  breezeVx: 0.011,
  breezeVy: 0.005,
  weatherPadPx: 48,
  weatherSplashPoolSize: 18,
  weatherSplashLifeMs: 360,
  weatherTextures: {
    dot: 'lobby:weather-dot',
    streak: 'lobby:weather-streak',
    petal: 'lobby:weather-petal',
    leaf: 'lobby:weather-leaf',
    spark: 'lobby:weather-spark',
    splash: 'lobby:weather-splash',
  },
  glowSpeed: 0.0026,
  festiveMaxTreeLights: 20,
} as const

const LOBBY_SURFACE_CONFIG = {
  textures: {
    footprint: 'lobby:surface-footprint',
    puff: 'lobby:surface-puff',
  },
  footprintFloors: [
    'floor',
    'floor-grass',
    'floor-lawn',
    'floor-hall',
    'floor-trail',
    'floor-road-h',
    'floor-road-v',
    'floor-bridge',
  ],
  carveFloors: ['floor', 'floor-grass', 'floor-lawn', 'floor-hall', 'floor-trail'],
  footprintPoolSize: 96,
  footprintLifeMs: 12_000,
  footprintFadeStart: 0.55,
  footprintAlpha: 0.72,
  footprintStepTiles: 0.42,
  footprintStrideOffset: 0.12,
  carvePoolSize: 96,
  carveLifeMs: 28_000,
  carveFadeStart: 0.68,
  regrowTickMs: 650,
  carveTrailRadiusTiles: 0.52,
  carveImpactRadiusTiles: 0.85,
  carveMinSpacingTiles: 0.4,
  restoreRadiusTiles: 1.25,
  puffPoolSize: 48,
  stepPuffLifeMs: 420,
  carvePuffLifeMs: 720,
} as const

export { LOBBY_AMBIENT_CONFIG, LOBBY_SURFACE_CONFIG, PHASER_CONSTANTS, WALK_CYCLE_FRAMES }
