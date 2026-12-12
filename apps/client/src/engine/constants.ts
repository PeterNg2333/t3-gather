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
  breezeCount: 10,
  breezeVx: 0.011,
  breezeVy: 0.005,
  glowSpeed: 0.0026,
  petalTints: [0xffd7e2, 0xfff3b0, 0xd9f99d],
} as const

export { LOBBY_AMBIENT_CONFIG, PHASER_CONSTANTS, WALK_CYCLE_FRAMES }
