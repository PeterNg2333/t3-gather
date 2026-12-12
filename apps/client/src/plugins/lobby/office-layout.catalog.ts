import { CAMPUS_SURFACES } from '@/shared/lobby/campus.catalog.ts'
import { ARENA } from '@/shared/lobby/arena/arena.helper.ts'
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
  h: 'floor-road-h',
  v: 'floor-road-v',
  c: 'floor-carpet',
  m: 'floor-meeting',
  l: 'floor-lounge',
  g: 'floor-grass',
  d: 'floor-deck',
  '~': 'floor-river',
  b: 'floor-bridge',
}

const WORLD_PORTALS = {
  F: { id: 'qq-farm', label: 'Farm' },
  W: { id: 'scene-artwork', label: 'Art workshop' },
  B: { id: 'personal-base', label: 'My base' },
} as const

const OFFICE_FILLS: readonly TileFillSpec[] = [
  { x: 5, y: 4, w: 39, h: 7, symbol: 'c' },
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
  { x: 4, y: 11, w: 41, h: 2, symbol: '#' },
  { x: 22, y: 11, w: 4, h: 2, symbol: 'v' },
]

const CAMPUS_FILLS: readonly TileFillSpec[] = [
  { x: 1, y: 14, w: 46, h: 21, symbol: 'g' },
  ...CAMPUS_SURFACES.map(({ material, x, y, w, h }) => ({
    x,
    y,
    w,
    h,
    symbol: material === 'deck' ? 'd' : 'v',
  })),
  { x: 22, y: 13, w: 4, h: 12, symbol: 'v' },
  { x: 8, y: 26, w: 2, h: 4, symbol: 'v' },
  { x: 39, y: 25, w: 2, h: 2, symbol: 'v' },
  { x: 21, y: 16, w: 6, h: 6, symbol: 'v' },
  { x: 20, y: 17, w: 8, h: 4, symbol: 'v' },
  { x: 1, y: 18, w: 46, h: 2, symbol: 'h' },
  { x: 32, y: 14, w: 4, h: 21, symbol: 'v' },
  { x: 33, y: 14, w: 2, h: 21, symbol: '~' },
  { x: 33, y: 17, w: 2, h: 4, symbol: 'b' },
  { x: 33, y: 28, w: 2, h: 2, symbol: 'b' },
  { x: ARENA.x, y: ARENA.y, w: ARENA.w, h: ARENA.h, symbol: 'c' },
  { x: 23, y: 15, w: 1, h: 1, symbol: 'S' },
  { x: 11, y: 17, w: 2, h: 1, symbol: 'F' },
  { x: 4, y: 22, w: 2, h: 2, symbol: 'W' },
  { x: 40, y: 17, w: 2, h: 1, symbol: 'B' },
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
  { id: 'rug-product-west', asset: 'rug', layer: 'floor', x: 5, y: 4, w: 5, h: 4 },
  { id: 'rug-product-east', asset: 'rug', layer: 'floor', x: 14, y: 4, w: 5, h: 4 },
  { id: 'rug-meeting', asset: 'rug', layer: 'floor', x: 20, y: 4, w: 4, h: 3 },
  { id: 'rug-cx-west', asset: 'rug', layer: 'floor', x: 30, y: 4, w: 5, h: 4 },
  { id: 'rug-cx-east', asset: 'rug', layer: 'floor', x: 39, y: 4, w: 5, h: 4 },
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
    solid: true,
    interaction: { kind: 'reaction', label: 'Admire blossoms', text: 'Sakura breeze 🌸' },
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
    interaction: { kind: 'warp', label: 'Warp to PvP Arena', to: { x: 23, y: 26 } },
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
    interaction: { kind: 'game', label: "Texas Hold'em", gameId: 'texas-holdem' },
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
    id: 'warp-west-plaza',
    asset: 'warp-signpost',
    x: 1,
    y: 16,
    w: 1,
    h: 1,
    solid: true,
    interaction: { kind: 'warp', label: 'Warp to Grand Plaza', to: { x: 23, y: 16 } },
  },
  {
    id: 'lounge-sofa',
    asset: 'sofa',
    x: 10,
    y: 21,
    w: 3,
    h: 2,
    solid: true,
    interaction: { kind: 'seat', label: 'Lounge sofa', facing: 'down' },
  },
  {
    id: 'lounge-table',
    asset: 'round-table',
    x: 11,
    y: 23,
    w: 2,
    h: 2,
    solid: true,
    interaction: { kind: 'seat', label: 'Lounge table', facing: 'up' },
  },
  {
    id: 'lounge-chair',
    asset: 'armchair',
    layer: 'world',
    x: 9,
    y: 23,
    w: 1,
    h: 2,
    interaction: { kind: 'seat', label: 'Lounge chair', facing: 'up' },
  },
  {
    id: 'workshop-desk',
    asset: 'meeting-table',
    x: 6,
    y: 21,
    w: 2,
    h: 2,
    solid: true,
    interaction: { kind: 'seat', label: 'Workshop desk', facing: 'up', action: 'working' },
  },
  {
    id: 'workshop-stool',
    asset: 'chair',
    layer: 'world',
    x: 6,
    y: 23,
    w: 1,
    h: 1,
    interaction: { kind: 'seat', label: 'Workshop chair', facing: 'up', action: 'working' },
  },
  { id: 'workshop-flowers', asset: 'flower-planter', x: 3, y: 25, w: 2, h: 1, solid: true },
  { id: 'terrace-flowers', asset: 'flower-planter', x: 8, y: 14, w: 2, h: 1, solid: true },
  { id: 'terrace-plant', asset: 'plant-tall', x: 3, y: 17, w: 1, h: 1, solid: true },
  { id: 'workshop-plant', asset: 'plant-tall', x: 13, y: 21, w: 1, h: 1, solid: true },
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
    id: 'lounge-flower-planter',
    asset: 'flower-planter',
    x: 12,
    y: 25,
    w: 2,
    h: 1,
    solid: true,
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
]

const PERIMETER_NATURE_OBJECTS: readonly LobbyObject[] = [
  { asset: 'tree', x: 1, y: 2, w: 2, h: 1, solid: true },
  { asset: 'tree', x: 1, y: 10, w: 2, h: 1, solid: true },
  { asset: 'cherry-tree', x: 1, y: 24, w: 2, h: 2, solid: true },
  { asset: 'tree', x: 2, y: 31, w: 2, h: 1, solid: true },
  { asset: 'tree', x: 10, y: 31, w: 2, h: 1, solid: true },
  { asset: 'tree', x: 38, y: 31, w: 2, h: 1, solid: true },
  { asset: 'tree', x: 44, y: 28, w: 2, h: 1, solid: true },
  { asset: 'tree', x: 1, y: 6, w: 2, h: 1, solid: true },
  { asset: 'tree', x: 46, y: 4, w: 1, h: 1, solid: true },
  { asset: 'tree', x: 46, y: 7, w: 1, h: 1, solid: true },
  { asset: 'cherry-tree', x: 46, y: 11, w: 1, h: 1, solid: true },
  { asset: 'tree', x: 14, y: 16, w: 2, h: 1, solid: true },
  { asset: 'cherry-tree', x: 18, y: 15, w: 2, h: 2, solid: true },
  { asset: 'tree', x: 1, y: 22, w: 2, h: 1, solid: true },
  { asset: 'tree', x: 1, y: 29, w: 3, h: 1, solid: true },
  { asset: 'tree', x: 4, y: 33, w: 2, h: 1, solid: true },
  { asset: 'cherry-tree', x: 11, y: 27, w: 3, h: 2, solid: true },
  { asset: 'tree', x: 13, y: 33, w: 2, h: 1, solid: true },
  { asset: 'tree', x: 36, y: 16, w: 2, h: 1, solid: true },
  { asset: 'cherry-tree', x: 37, y: 22, w: 2, h: 2, solid: true },
  { asset: 'tree', x: 44, y: 22, w: 3, h: 1, solid: true },
  { asset: 'tree', x: 42, y: 32, w: 3, h: 1, solid: true },
  { asset: 'cherry-tree', x: 36, y: 32, w: 2, h: 2, solid: true },
]

const CAMPUS_ZONES: readonly LobbyZone[] = [
  { label: 'Office · 777', x: 5, y: 1, w: 39, h: 1 },
  { label: 'Product team', x: 5, y: 4, w: 14, h: 1 },
  { label: 'Meeting room', x: 20, y: 4, w: 5, h: 1 },
  { label: 'Pantry', x: 26, y: 4, w: 3, h: 1 },
  { label: 'CX team', x: 30, y: 4, w: 14, h: 1 },
  { label: 'Grand plaza', x: 19, y: 14, w: 10, h: 1 },
  { label: 'Game boulevard', x: 2, y: 13, w: 13, h: 1 },
  { label: 'Art workshop', x: 2, y: 21, w: 8, h: 1 },
  { label: 'Cottage lane', x: 36, y: 13, w: 10, h: 1 },
  { label: 'Shallow creek', x: 32, y: 21, w: 4, h: 1 },
  { label: 'PvP arena', x: ARENA.x, y: ARENA.y, w: ARENA.w, h: ARENA.h },
]

export {
  CAMPUS_FILLS,
  CAMPUS_ZONES,
  OFFICE_DESK_SPECS,
  OFFICE_FILLS,
  OFFICE_INTERIOR_OBJECTS,
  PERIMETER_NATURE_OBJECTS,
  PLAZA_AND_WING_OBJECTS,
  SPAWN_POINTS,
  WORLD_FLOORS,
  WORLD_PORTALS,
}
export type { DeskSeatSpec, TileFillSpec }
