const WIDTH = 9
const HEIGHT = 7
const CELL_COUNT = WIDTH * HEIGHT
const SPAWNS = [0, CELL_COUNT - 1, WIDTH - 1, CELL_COUNT - WIDTH]
const MAP_NAME = 'Coral Cove'
const MAP = [
  '..b.+.r..',
  '.#~#~#~#.',
  's~+~~~+~b',
  '~#~#r#~#~',
  'b~+~~~+~s',
  '.#~#~#~#.',
  '..r.+.b..',
].join('')
const POWER_UPS = ['capacity', 'range', 'speed'] as const
type PowerUp = (typeof POWER_UPS)[number]
const CRATE_DROPS: ReadonlyMap<number, PowerUp> = new Map(
  [...MAP].flatMap<[number, PowerUp]>((tile, cell) => {
    switch (tile) {
      case 'b':
        return [[cell, 'capacity']]
      case 'r':
        return [[cell, 'range']]
      case 's':
        return [[cell, 'speed']]
      default:
        return []
    }
  }),
)
const WALLS = new Set([...MAP].flatMap((tile, cell) => (tile === '#' ? [cell] : [])))
const CRATES = [...MAP].flatMap((tile, cell) =>
  tile === '+' || CRATE_DROPS.has(cell) ? [cell] : [],
)
const DIRECTIONS = ['up', 'left', 'right', 'down'] as const
const TEAM_NAMES = ['Tide', 'Reef'] as const
const FRAME_MS = 50
const MOVE_MS = 150
const SPEED_STEP_MS = 50
const MATCH_MS = 150_000
const CONNECT_MS = 25_000
const IDLE_MS = 600_000
const BALLOON_MS = 2300
const STARTING_POWER = { capacity: 1, range: 2, speed: 1 }
const MAX_POWER = { capacity: 3, range: 4, speed: 2 }
const POWER_LABELS = {
  capacity: { pickup: 'Extra balloon', stat: 'Balloon capacity' },
  range: { pickup: 'Wider splash', stat: 'Splash range' },
  speed: { pickup: 'Speed boost', stat: 'Speed level' },
}
const TRAP_MS = 3500
const SPLASH_MS = 350

export {
  BALLOON_MS,
  CELL_COUNT,
  CONNECT_MS,
  CRATES,
  CRATE_DROPS,
  DIRECTIONS,
  FRAME_MS,
  HEIGHT,
  IDLE_MS,
  MAP,
  MAP_NAME,
  MATCH_MS,
  MAX_POWER,
  MOVE_MS,
  POWER_UPS,
  POWER_LABELS,
  SPAWNS,
  SPLASH_MS,
  SPEED_STEP_MS,
  STARTING_POWER,
  TEAM_NAMES,
  TRAP_MS,
  WALLS,
  WIDTH,
}
export type { PowerUp }
