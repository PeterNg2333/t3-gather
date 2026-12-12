const PHASER_CONSTANTS = {
  filterNearest: 1,
  defaultAnimationRepeat: -1,
  tintMultiply: 0,
  tintFill: 1,
} as const

const WALK_CYCLE_FRAMES = [0, 1, 0, 2] as const

const LOBBY_AMBIENT_CONFIG = {
  textures: {
    grass: 'lobby:ambient-grass',
    flower: 'lobby:ambient-flower',
    mote: 'lobby:ambient-mote',
    glow: 'lobby:ambient-glow',
  },
  meadowFloor: 'floor-hall',
  hash: { x: 73_856_093, y: 19_349_663 },
  maxTufts: 48,
  tuftSpacingModulo: 11,
  flowerModulo: 3,
  swaySpeed: 0.0024,
  swayAngle: 0.11,
  canopySpeed: 0.0014,
  canopyAngle: 0.02,
  rustleRadiusTiles: 0.85,
  rustleDecayMs: 480,
  rustleBounce: 0.45,
  rustleSquash: 0.22,
  rustlePoolSize: 16,
  rustleLifeMs: 520,
  breezeCount: 10,
  breezeVx: 0.011,
  breezeVy: 0.005,
  glowSpeed: 0.0026,
  exclusionZones: [
    { x0: 19, x1: 29, y0: 14, y1: 24 },
    { x0: 15, x1: 32, y0: 24, y1: 35 },
    { x0: 32, x1: 35, y0: 14, y1: 35 },
    { x0: 0, x1: 48, y0: 17, y1: 20 },
  ],
  petalTints: [0xffd7e2, 0xfff3b0, 0xd9f99d],
} as const

export { LOBBY_AMBIENT_CONFIG, PHASER_CONSTANTS, WALK_CYCLE_FRAMES }
