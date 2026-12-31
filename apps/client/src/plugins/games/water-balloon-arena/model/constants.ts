const WIDTH = 9
const HEIGHT = 7
const CELL_COUNT = WIDTH * HEIGHT
const SPAWNS = [0, CELL_COUNT - 1, WIDTH - 1, CELL_COUNT - WIDTH]
const MAP_NAME = 'Coral Cove'
const MAP = [
  '..+.+.+..',
  '.#~#~#~#.',
  '+~+~~~+~+',
  '~#~#+#~#~',
  '+~+~~~+~+',
  '.#~#~#~#.',
  '..+.+.+..',
].join('')
const POWER_UPS = ['capacity', 'range', 'speed'] as const
type PowerUp = (typeof POWER_UPS)[number]
const LAYOUTS = [
  MAP,
  ['...~~~...', '..#~#~#..', '.~~#~#~~.', '~#~~~~~#~', '.~~#~#~~.', '..#~#~#..', '...~~~...'].join(
    '',
  ),
  ['.........', '..~#~#~..', '~#~~~~~#~', '~~#~#~#~~', '~#~~~~~#~', '..~#~#~..', '.........'].join(
    '',
  ),
  ['....#....', '..#~~~#..', '..~~#~~..', '.#~~~~~#.', '..~~#~~..', '..#~~~#..', '....#....'].join(
    '',
  ),
  ['...~.~...', '..~#.#~..', '.~#~~~#~.', '#~~.#.~~#', '.~#~~~#~.', '..~#.#~..', '...~.~...'].join(
    '',
  ),
].map((tiles) => ({
  tiles,
  walls: new Set([...tiles].flatMap((tile, cell) => (tile === '#' ? [cell] : []))),
}))
const CRATE_PAIRS = 7
const CRATES = [...MAP].flatMap((tile, cell) => (tile === '+' ? [cell] : []))
const DROPS_PER_SIDE: readonly PowerUp[] = ['capacity', 'capacity', 'range', 'range', 'speed']
const STARTER_CRATES = [2, WIDTH - 3]
const DIRECTIONS = ['up', 'left', 'right', 'down'] as const
const TEAM_NAMES = ['Tide', 'Reef'] as const
const FRAME_MS = 50
const MOVE_MS = 150
const SPEED_STEP_MS = 50
const MATCH_MS = 150_000
const CONNECT_MS = 25_000
const DIRECT_GRACE_MS = 5000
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
const ROOM_VERSION = 3

export {
  BALLOON_MS,
  CELL_COUNT,
  CONNECT_MS,
  CRATES,
  DIRECTIONS,
  DIRECT_GRACE_MS,
  DROPS_PER_SIDE,
  FRAME_MS,
  HEIGHT,
  IDLE_MS,
  LAYOUTS,
  CRATE_PAIRS,
  MAP_NAME,
  MATCH_MS,
  MAX_POWER,
  MOVE_MS,
  POWER_UPS,
  POWER_LABELS,
  ROOM_VERSION,
  SPAWNS,
  SPLASH_MS,
  SPEED_STEP_MS,
  STARTER_CRATES,
  STARTING_POWER,
  TEAM_NAMES,
  TRAP_MS,
  WIDTH,
}
export type { PowerUp }
