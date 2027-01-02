import { CAMPUS_SURFACES } from '@/shared/lobby/campus.catalog.ts'
import { ARENA, STAGE } from '@/shared/lobby/arena/arena.helper.ts'
import type { LobbyObject, LobbyZone } from '@/shared/lobby/layout.dto.ts'
import type { GridPosition } from '@/shared/types.ts'

interface TileFillSpec {
  x: number
  y: number
  w: number
  h: number
  symbol: string
}

interface DeskSeatSpec {
  id: string
  chairId: string
  asset: string
  label: string
  x: number
  y: number
}

const WORLD_FLOORS: Readonly<Record<string, string>> = {
  a: 'floor-lawn',
  h: 'floor-road-h',
  v: 'floor-road-v',
  c: 'floor-carpet',
  m: 'floor-meeting',
  l: 'floor-lounge',
  g: 'floor-grass',
  d: 'floor-deck',
  '+': 'floor-trail',
  '=': 'floor-pier',
  '~': 'floor-river',
  b: 'floor-bridge',
  i: 'floor-sea-ice',
}

const WORLD_PORTALS = {
  F: { id: 'qq-farm', label: 'Farm' },
  B: { id: 'personal-base', label: 'My base' },
} as const

const OFFICE_FRONT = {
  aisleY: 11,
  wallY: 12,
  doorBottom: 13.43,
  glassOpacity: 0.5,
  lintelOpacity: 0.72,
} as const

const OFFICE_FILLS: readonly TileFillSpec[] = [
  { x: 5, y: 4, w: 39, h: OFFICE_FRONT.wallY - 4, symbol: 'c' },
  { x: 20, y: 4, w: 5, h: 4, symbol: 'm' },
  { x: 26, y: 4, w: 3, h: 5, symbol: 'l' },
  { x: 4, y: 1, w: 41, h: 3, symbol: '#' },
  { x: 4, y: 4, w: 1, h: 9, symbol: '#' },
  { x: 44, y: 4, w: 1, h: 9, symbol: '#' },
  { x: 19, y: 4, w: 1, h: 5, symbol: '#' },
  { x: 19, y: 8, w: 6, h: 1, symbol: '#' },
  { x: 21, y: 8, w: 2, h: 1, symbol: 'm' },
  { x: 25, y: 4, w: 1, h: 5, symbol: '#' },
  { x: 26, y: 7, w: 1, h: 2, symbol: '#' },
  { x: 28, y: 7, w: 1, h: 2, symbol: '#' },
  { x: 29, y: 4, w: 1, h: 5, symbol: '#' },
  { x: 4, y: OFFICE_FRONT.wallY, w: 41, h: 1, symbol: '#' },
  { x: 22, y: OFFICE_FRONT.aisleY, w: 4, h: 2, symbol: 'v' },
]

const CAMPUS_FILLS: readonly TileFillSpec[] = [
  ...CAMPUS_SURFACES.map(({ material, x, y, w, h }) => ({
    x,
    y,
    w,
    h,
    symbol: material === 'deck' ? 'd' : 'v',
  })),
  { x: 22, y: 13, w: 4, h: 12, symbol: 'v' },
  { x: 33, y: 13, w: 2, h: 1, symbol: '#' },
  { x: 21, y: 16, w: 6, h: 6, symbol: 'v' },
  { x: 20, y: 17, w: 8, h: 4, symbol: 'v' },
  { x: 1, y: 18, w: 46, h: 2, symbol: 'h' },
  { x: 33, y: 14, w: 3, h: 22, symbol: 'v' },
  { x: 33, y: 14, w: 2, h: 22, symbol: '~' },
  { x: 33, y: 17, w: 2, h: 4, symbol: 'b' },
  { x: 33, y: 28, w: 2, h: 2, symbol: 'b' },
  { x: 23, y: 15, w: 1, h: 1, symbol: 'S' },
  { x: 11, y: 17, w: 2, h: 1, symbol: 'F' },
  { x: 39, y: 17, w: 2, h: 1, symbol: 'B' },
  { ...STAGE, symbol: 'd' },
]

const SPAWN_POINTS: readonly GridPosition[] = Array.from({ length: 15 }, (_, index) => ({
  x: 21 + (index % 5),
  y: 14 + Math.floor(index / 5),
}))

const DESK_VARIANTS = [
  { asset: 'desk-pc', style: 'dev' },
  { asset: 'desk-design', style: 'design' },
  { asset: 'desk-boba', style: 'cozy' },
  { asset: 'desk-pm', style: 'PM' },
  { asset: 'desk-cx', style: 'ops' },
  { asset: 'desk-ultrawide', style: 'ultrawide' },
] as const

const OFFICE_DESK_ROWS = [4, 6, 8] as const

const buildWingDesks = (
  team: 'product' | 'cx',
  columns: readonly number[],
  variantOffset: number,
): DeskSeatSpec[] => {
  const title = team === 'product' ? 'Product' : 'CX'
  const specs: DeskSeatSpec[] = []
  OFFICE_DESK_ROWS.forEach((y, rowIndex) => {
    columns.forEach((x, colIndex) => {
      const index = rowIndex * columns.length + colIndex
      const variant = DESK_VARIANTS[(index + variantOffset) % DESK_VARIANTS.length]
      specs.push({
        id: `${team}-desk-${rowIndex}-${colIndex}`,
        chairId: `${team}-chair-${rowIndex}-${colIndex}`,
        asset: variant.asset,
        label: `${title} ${variant.style} desk`,
        x,
        y,
      })
    })
  })
  return specs
}

const OFFICE_DESK_SPECS: readonly DeskSeatSpec[] = [
  ...buildWingDesks('product', [5, 8, 11, 14, 17], 0),
  ...buildWingDesks('cx', [30, 33, 36, 39, 42], 3),
]

const OFFICE_INTERIOR_OBJECTS: readonly LobbyObject[] = [
  ...[7, 19, 27, 39].map((x): LobbyObject => ({
    id: 'window-box-' + x,
    asset: 'flower-planter',
    layer: 'world',
    x,
    y: 12,
    w: 2,
    h: 1,
  })),
  { id: 'rug-product-west', asset: 'rug', layer: 'floor', x: 5, y: 4, w: 5, h: 6 },
  { id: 'rug-product-east', asset: 'rug', layer: 'floor', x: 14, y: 4, w: 5, h: 6 },
  { id: 'rug-meeting', asset: 'rug', layer: 'floor', x: 20, y: 4, w: 5, h: 3 },
  { id: 'rug-cx-west', asset: 'rug', layer: 'floor', x: 30, y: 4, w: 5, h: 6 },
  { id: 'rug-cx-east', asset: 'rug', layer: 'floor', x: 39, y: 4, w: 5, h: 6 },
  { id: 'office-plant-p1', asset: 'plant-tall', x: 7, y: 4, w: 1, h: 1, solid: true },
  { id: 'office-plant-p2', asset: 'plant-small', x: 13, y: 4, w: 1, h: 1, solid: true },
  { id: 'office-plant-m1', asset: 'plant-tall', x: 20, y: 4, w: 1, h: 1, solid: true },
  { id: 'office-plant-c1', asset: 'plant-small', x: 32, y: 4, w: 1, h: 1, solid: true },
  { id: 'office-plant-c2', asset: 'plant-tall', x: 38, y: 4, w: 1, h: 1, solid: true },
  { id: 'office-plant-foyer-w', asset: 'plant-small', x: 20, y: 9, w: 1, h: 1, solid: true },
  { id: 'office-plant-foyer-e', asset: 'plant-small', x: 28, y: 9, w: 1, h: 1, solid: true },
  {
    id: 'meeting-table',
    asset: 'meeting-table',
    x: 21,
    y: 5,
    w: 3,
    h: 1,
    solid: true,
    interaction: { kind: 'seat', label: 'Glass meeting room', facing: 'up', action: 'working' },
  },
  {
    id: 'meeting-chair-top-left',
    asset: 'chair',
    layer: 'world',
    x: 21,
    y: 4,
    w: 1,
    h: 1,
    interaction: { kind: 'seat', label: 'Meeting chair', facing: 'down', action: 'working' },
  },
  {
    id: 'meeting-chair-top-right',
    asset: 'chair',
    layer: 'world',
    x: 23,
    y: 4,
    w: 1,
    h: 1,
    interaction: { kind: 'seat', label: 'Meeting chair', facing: 'down', action: 'working' },
  },
  {
    id: 'meeting-chair-left',
    asset: 'chair',
    layer: 'world',
    x: 21,
    y: 6,
    w: 1,
    h: 1,
    interaction: { kind: 'seat', label: 'Meeting chair', facing: 'up', action: 'working' },
  },
  {
    id: 'meeting-chair-right',
    asset: 'chair',
    layer: 'world',
    x: 23,
    y: 6,
    w: 1,
    h: 1,
    interaction: { kind: 'seat', label: 'Meeting chair', facing: 'up', action: 'working' },
  },
  {
    id: 'coffee',
    asset: 'coffee-counter',
    x: 26,
    y: 4,
    w: 3,
    h: 1,
    solid: true,
    interaction: { kind: 'reaction', label: 'Coffee break', text: 'Coffee time ☕' },
  },
  { asset: 'water-cooler', x: 28, y: 5, w: 1, h: 1, solid: true },
  {
    id: 'cafe-table',
    asset: 'round-table',
    x: 26,
    y: 6,
    w: 1,
    h: 1,
    solid: true,
    interaction: { kind: 'seat', label: 'Pantry table', facing: 'up' },
  },
]

const PLAZA_AND_WING_OBJECTS: readonly LobbyObject[] = [
  {
    id: 'plaza-fountain',
    asset: 'plaza-fountain',
    x: 23,
    y: 18,
    w: 2,
    h: 2,
    solid: true,
    interaction: { kind: 'reaction', label: 'Make a wish', text: 'Tossed a lucky coin ✨' },
  },
  {
    id: 'plaza-cafe',
    asset: 'cafe-umbrella',
    x: 7,
    y: 15,
    w: 2,
    h: 2,
    solid: true,
    interaction: { kind: 'seat', label: 'Tavern terrace', facing: 'down' },
  },
  {
    id: 'plaza-cherry-tree',
    asset: 'cherry-tree',
    x: 27,
    y: 15,
    w: 2,
    h: 2,
    layer: 'world',
    interaction: { kind: 'reaction', label: 'Admire blossoms', text: 'Sakura breeze 🌸' },
  },
  {
    id: 'plaza-ginkgo-tree',
    asset: 'tree-ginkgo',
    x: 28,
    y: 22,
    w: 2,
    h: 2,
    layer: 'world',
    interaction: {
      kind: 'reaction',
      label: 'Admire ginkgo tree',
      text: 'Golden ginkgo leaves drift by 🍂✨',
    },
  },
  {
    id: 'water-balloon-booth',
    asset: 'slot-water-balloon',
    x: 36,
    y: 14,
    w: 3,
    h: 3,
    solid: true,
    interaction: { kind: 'game', label: 'Water Balloon', gameId: 'water-balloon-arena' },
  },
  {
    id: 'plaza-gachapon',
    asset: 'gachapon',
    x: 18,
    y: 21,
    w: 1,
    h: 1,
    solid: true,
    interaction: {
      kind: 'reaction',
      label: 'Try gachapon',
      text: 'Lucky draw: Zero prod bugs today! 🎲',
    },
  },
  {
    id: 'plaza-notice-board',
    asset: 'notice-board',
    x: 19,
    y: 21,
    w: 2,
    h: 1,
    solid: true,
    interaction: {
      kind: 'reaction',
      label: 'Read notice board',
      text: 'Welcome to 777 Campus! 📌',
    },
  },
  {
    id: 'plaza-flower-planter',
    asset: 'flower-planter',
    x: 26,
    y: 21,
    w: 2,
    h: 1,
    solid: true,
  },
  {
    id: 'garden-cat',
    asset: 'lobby-cat',
    x: 26,
    y: 16,
    w: 1,
    h: 1,
    interaction: {
      kind: 'reaction',
      label: 'Pet the cat',
      text: 'Purr! ♥',
      action: 'interact',
      durationMs: 2500,
    },
  },
  {
    id: 'warp-boulevard',
    asset: 'warp-signpost',
    x: 17,
    y: 16,
    w: 1,
    h: 1,
    solid: true,
    interaction: { kind: 'warp', label: 'Warp to Game Boulevard', to: { x: 9, y: 18 } },
  },
  {
    id: 'warp-cottages',
    asset: 'warp-signpost',
    x: 30,
    y: 16,
    w: 1,
    h: 1,
    solid: true,
    interaction: { kind: 'warp', label: 'Warp to Cottage Lane', to: { x: 38, y: 18 } },
  },
  {
    id: 'warp-arena',
    asset: 'warp-signpost',
    x: 16,
    y: 21,
    w: 1,
    h: 1,
    solid: true,
    interaction: { kind: 'warp', label: 'Warp to PvP Arena', to: { x: 23, y: 28 } },
  },
  {
    id: 'warp-office',
    asset: 'warp-signpost',
    x: 29,
    y: 21,
    w: 1,
    h: 1,
    solid: true,
    interaction: { kind: 'warp', label: 'Warp to Office 777', to: { x: 23, y: 10 } },
  },
  {
    id: 'holdem-tavern',
    asset: 'slot-holdem-tavern',
    x: 3,
    y: 14,
    w: 4,
    h: 3,
    solid: true,
    interaction: {
      kind: 'game',
      label: 'Card Hall',
      gameId: 'card-hall',
      gameIds: ['big-two', 'texas-holdem'],
    },
  },
  {
    id: 'farm-barn',
    asset: 'slot-farm-barn',
    x: 10,
    y: 14,
    w: 4,
    h: 3,
    solid: true,
    interaction: { kind: 'game', label: 'Farm', gameId: 'qq-farm' },
  },
  {
    id: 'lunar-festival-pavilion',
    asset: 'slot-lunar-festival',
    x: 19,
    y: 22,
    w: 3,
    h: 2,
    solid: true,
    interaction: { kind: 'game', label: '新春會場', gameId: 'lunar-new-year' },
  },
  {
    id: 'warp-west-plaza',
    asset: 'warp-signpost',
    x: 1,
    y: 16,
    w: 1,
    h: 1,
    solid: true,
    interaction: { kind: 'warp', label: 'Warp to Grand Plaza', to: { x: 23, y: 16 } },
  },
  { id: 'terrace-flowers', asset: 'flower-planter', x: 8, y: 14, w: 2, h: 1, solid: true },
  { id: 'terrace-plant', asset: 'plant-tall', x: 3, y: 17, w: 1, h: 1, solid: true },
  {
    id: 'cottage-wood',
    asset: 'cottage-wood',
    x: 39,
    y: 14,
    w: 3,
    h: 3,
    solid: true,
    interaction: { kind: 'game', label: 'My Base', gameId: 'personal-base' },
  },
  {
    id: 'cottage-mushroom',
    asset: 'cottage-mushroom',
    x: 41,
    y: 21,
    w: 3,
    h: 3,
    solid: true,
    interaction: { kind: 'game', label: 'My Base', gameId: 'personal-base' },
  },
  {
    id: 'hk-tycoon-hall',
    asset: 'slot-hk-tycoon',
    x: 37,
    y: 20,
    w: 2,
    h: 2,
    solid: true,
    interaction: { kind: 'game', label: 'HK Tycoon', gameId: 'hk-tycoon' },
  },
  {
    id: 'fortune-shrine',
    asset: 'slot-fortune-shrine',
    x: 30,
    y: 14,
    w: 3,
    h: 2,
    solid: true,
    interaction: { kind: 'game', label: 'Fortune', gameId: 'fortune' },
  },
  {
    id: 'meadow-treehouse',
    asset: 'treehouse',
    x: 5,
    y: 27,
    w: 4,
    h: 3,
    solid: true,
    interaction: {
      kind: 'reaction',
      label: 'Climb treehouse',
      text: 'Best view on 777 Campus! 🌳✨',
      action: 'interact',
      durationMs: 3000,
    },
  },
  {
    id: 'meadow-picnic',
    asset: 'picnic-blanket',
    layer: 'floor',
    x: 37,
    y: 26,
    w: 4,
    h: 3,
    interaction: { kind: 'seat', label: 'Meadow picnic blanket', facing: 'down' },
  },
  {
    id: 'warp-east-plaza',
    asset: 'warp-signpost',
    x: 44,
    y: 16,
    w: 1,
    h: 1,
    solid: true,
    interaction: { kind: 'warp', label: 'Warp to Grand Plaza', to: { x: 23, y: 16 } },
  },
  {
    id: 'autumn-ginkgo-entrance',
    asset: 'tree-ginkgo',
    x: 47,
    y: 20,
    w: 2,
    h: 2,
    layer: 'world',
    interaction: {
      kind: 'reaction',
      label: 'Admire ginkgo tree',
      text: 'Golden ginkgo leaves drift by 🍂✨',
    },
  },
  {
    id: 'autumn-ginkgo-grove',
    asset: 'tree-ginkgo',
    x: 48,
    y: 26,
    w: 3,
    h: 2,
    layer: 'world',
    interaction: {
      kind: 'reaction',
      label: 'Admire ginkgo tree',
      text: 'Golden ginkgo leaves drift by 🍂✨',
    },
  },
]

const coastalTrees: LobbyObject[] = [
  [56, 11, 2],
  [51, 12, 2],
  [48, 16, 2],
  [56, 17, 2],
  [50, 21, 2],
  [55, 23, 2],
  [46, 24, 2],
  [52, 26, 2],
  [56, 29, 3],
  [50, 30, 2],
  [45, 30, 2],
  [48, 33, 3],
  [42, 36, 3],
  [47, 37, 2],
  [43, 40, 2],
  [7, 38, 2],
  [11, 36, 2],
  [13, 38, 2],
  [21, 35, 2],
  [26, 38, 2],
].map(([x, y, w], i): LobbyObject => ({
  id: `coast-tree-${x}-${y}`,
  asset: i % 3 ? 'tree' : 'cherry-tree',
  x,
  y,
  w,
  h: 1,
  layer: 'world',
}))

const PERIMETER_NATURE_OBJECTS: readonly LobbyObject[] = [
  { id: 'tree-104', asset: 'tree', x: 1, y: 2, w: 2, h: 1, layer: 'world' },
  { id: 'tree-105', asset: 'tree', x: 1, y: 10, w: 2, h: 1, layer: 'world' },
  { id: 'cherry-tree-106', asset: 'cherry-tree', x: 1, y: 24, w: 2, h: 2, layer: 'world' },
  { id: 'tree-107', asset: 'tree', x: 2, y: 31, w: 2, h: 1, layer: 'world' },
  { id: 'tree-108', asset: 'tree', x: 10, y: 31, w: 2, h: 1, layer: 'world' },
  { id: 'tree-109', asset: 'tree', x: 38, y: 31, w: 2, h: 1, layer: 'world' },
  { id: 'tree-110', asset: 'tree', x: 44, y: 28, w: 2, h: 1, layer: 'world' },
  { id: 'tree-1-6', asset: 'tree', x: 1, y: 6, w: 2, h: 1, layer: 'world' },
  { id: 'tree-46-4', asset: 'tree', x: 46, y: 4, w: 1, h: 1, layer: 'world' },
  { id: 'tree-46-7', asset: 'tree', x: 46, y: 7, w: 1, h: 1, layer: 'world' },
  { id: 'cherry-tree-46-11', asset: 'cherry-tree', x: 46, y: 11, w: 1, h: 1, layer: 'world' },
  { id: 'tree-14-16', asset: 'tree', x: 14, y: 16, w: 2, h: 1, layer: 'world' },
  { id: 'cherry-tree-18-15', asset: 'cherry-tree', x: 18, y: 15, w: 2, h: 2, layer: 'world' },
  { id: 'orchard-oak', asset: 'tree', x: 4, y: 22, w: 3, h: 2, layer: 'world' },
  { id: 'orchard-cherry', asset: 'cherry-tree', x: 11, y: 22, w: 2, h: 2, layer: 'world' },
  { id: 'orchard-sapling', asset: 'tree', x: 13, y: 24, w: 2, h: 1, layer: 'world' },
  { id: 'tree-1-22', asset: 'tree', x: 1, y: 22, w: 2, h: 1, layer: 'world' },
  { id: 'tree-1-29', asset: 'tree', x: 1, y: 29, w: 3, h: 1, layer: 'world' },
  { id: 'tree-4-33', asset: 'tree', x: 4, y: 33, w: 2, h: 1, layer: 'world' },
  { id: 'cherry-tree-11-27', asset: 'cherry-tree', x: 11, y: 27, w: 3, h: 2, layer: 'world' },
  { id: 'tree-13-33', asset: 'tree', x: 13, y: 33, w: 2, h: 1, layer: 'world' },
  { id: 'tree-42-14', asset: 'tree', x: 42, y: 14, w: 2, h: 1, layer: 'world' },
  { id: 'cherry-tree-37-22', asset: 'cherry-tree', x: 37, y: 22, w: 2, h: 2, layer: 'world' },
  { id: 'tree-44-22', asset: 'tree', x: 44, y: 22, w: 3, h: 1, layer: 'world' },
  { id: 'tree-42-32', asset: 'tree', x: 42, y: 32, w: 3, h: 1, layer: 'world' },
  ...coastalTrees,
  { id: 'cherry-tree-36-32', asset: 'cherry-tree', x: 36, y: 32, w: 2, h: 2, layer: 'world' },
]

const CAMPUS_ZONES: readonly LobbyZone[] = [
  { label: 'Office · 777', x: 5, y: 1, w: 39, h: 1 },
  { label: 'Product team', x: 5, y: 4, w: 14, h: 1 },
  { label: 'Meeting room', x: 20, y: 4, w: 5, h: 1 },
  { label: 'Pantry', x: 26, y: 4, w: 3, h: 1 },
  { label: 'CX team', x: 30, y: 4, w: 14, h: 1 },
  { label: 'Grand plaza', x: 19, y: 14, w: 10, h: 1 },
  { label: 'Game boulevard', x: 2, y: 13, w: 13, h: 1 },
  { label: 'Cottage lane', x: 36, y: 13, w: 10, h: 1 },
  { label: 'Shallow creek', x: 32, y: 23, w: 4, h: 1 },
  { label: 'Spring orchard', x: 7, y: 20, w: 4, h: 1 },
  { label: 'Summer cove', x: 21, y: 41, w: 6, h: 1 },
  { label: 'Autumn grove', x: 46, y: 22, w: 4, h: 1 },
  { label: 'Winter ridge', x: 50, y: 9, w: 6, h: 1 },
  { label: 'PvP arena', x: ARENA.x, y: ARENA.y, w: ARENA.w, h: 1 },
]

export {
  CAMPUS_FILLS,
  CAMPUS_ZONES,
  OFFICE_DESK_SPECS,
  OFFICE_FILLS,
  OFFICE_FRONT,
  OFFICE_INTERIOR_OBJECTS,
  PERIMETER_NATURE_OBJECTS,
  PLAZA_AND_WING_OBJECTS,
  SPAWN_POINTS,
  WORLD_FLOORS,
  WORLD_PORTALS,
}
export type { DeskSeatSpec, TileFillSpec }
