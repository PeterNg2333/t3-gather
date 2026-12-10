import type { LobbyLayout, LobbyObject } from '@/shared/lobby/layout.dto.ts'
import { LOBBY_CONFIG } from './constants.ts'
import { ARENA } from '@/shared/lobby/arena/arena.helper.ts'
import type { LobbyStatue } from '@/shared/lobby/statue.dto.ts'
import { lobbyStatues } from './statues.catalog.ts'
import { statueObjects } from './statue-layout.helper.ts'

const buildOfficeCells = (hasStatues: boolean): string[] => {
  const { width, height } = LOBBY_CONFIG
  const cells = Array.from({ length: height }, () => Array<string>(width).fill('.'))
  const fill = (x: number, y: number, w: number, h: number, symbol: string) => {
    for (let row = y; row < y + h; row += 1) {
      for (let column = x; column < x + w; column += 1) cells[row][column] = symbol
    }
  }
  fill(0, 0, width, 1, '#')
  fill(0, height - 1, width, 1, '#')
  fill(0, 0, 1, height, '#')
  fill(width - 1, 0, 1, height, '#')
  fill(1, 1, 15, 5, 'c')
  fill(17, 1, 14, 5, 'c')
  fill(16, 1, 1, 5, '#')
  fill(1, 6, 30, 1, '#')
  fill(7, 6, 2, 1, '.')
  fill(23, 6, 2, 1, '.')
  fill(1, 10, 9, 5, 'l')
  fill(11, 10, 10, 5, 'm')
  fill(22, 10, 9, 5, 'g')
  fill(10, 10, 1, 5, '#')
  fill(21, 10, 1, 5, '#')
  fill(14, 8, 1, 1, 'S')
  fill(26, 12, 2, 2, 'F')
  fill(ARENA.x, ARENA.y, ARENA.w, ARENA.h, 'c')
  if (hasStatues) fill(11, 15, 10, 1, 'c')
  fill(3, 18, 2, 2, 'W')
  fill(26, 18, 2, 2, 'B')
  return cells.map((row) => row.join(''))
}

const buildDeskObjects = (): LobbyObject[] => {
  const objects: LobbyObject[] = []
  for (const [team, columns] of [
    ['product', [2, 6, 10]],
    ['cx', [18, 22, 26]],
  ] as const) {
    for (const [rowIndex, deskY] of [1, 3].entries()) {
      columns.forEach((x, index) => {
        const suffix = rowIndex === 0 ? `${index}` : `front-${index}`
        objects.push(
          {
            id: `${team}-desk-${suffix}`,
            asset: 'desk-pc',
            x,
            y: deskY,
            w: 2,
            h: 1,
            solid: true,
            interaction: {
              kind: 'seat',
              label: `${team === 'product' ? 'Product' : 'CX'} desk`,
              facing: 'up',
              action: 'working',
            },
          },
          {
            id: `${team}-chair-${suffix}`,
            asset: 'chair',
            layer: 'world',
            x,
            y: deskY + 1,
            w: 1,
            h: 1,
            interaction: { kind: 'seat', label: 'Desk chair', facing: 'up', action: 'working' },
          },
        )
      })
    }
  }
  return objects
}

const buildSharedObjects = (): LobbyObject[] => [
  {
    id: 'garden-cat',
    asset: 'lobby-cat',
    x: 24,
    y: 14,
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
    id: 'lounge-sofa',
    asset: 'sofa',
    x: 2,
    y: 11,
    w: 3,
    h: 2,
    solid: true,
    interaction: { kind: 'seat', label: 'Lounge sofa', facing: 'down' },
  },
  {
    id: 'lounge-table',
    asset: 'round-table',
    x: 6,
    y: 11,
    w: 2,
    h: 2,
    solid: true,
    interaction: { kind: 'seat', label: 'Lounge table', facing: 'up' },
  },
  {
    id: 'lounge-chair',
    asset: 'armchair',
    layer: 'world',
    x: 2,
    y: 14,
    w: 1,
    h: 1,
    interaction: { kind: 'seat', label: 'Lounge chair', facing: 'up' },
  },
  {
    id: 'coffee',
    asset: 'coffee-counter',
    x: 12,
    y: 11,
    w: 3,
    h: 2,
    solid: true,
    interaction: { kind: 'reaction', label: 'Coffee break', text: 'Coffee time ☕' },
  },
  {
    id: 'cafe-table',
    asset: 'round-table',
    x: 17,
    y: 11,
    w: 2,
    h: 2,
    solid: true,
    interaction: { kind: 'seat', label: 'Cafe table', facing: 'up' },
  },
  {
    asset: 'chair',
    layer: 'world',
    x: 17,
    y: 13,
    w: 1,
    h: 1,
    interaction: { kind: 'seat', label: 'Cafe chair', facing: 'up' },
  },
  {
    asset: 'chair',
    layer: 'world',
    x: 19,
    y: 12,
    w: 1,
    h: 1,
    interaction: { kind: 'seat', label: 'Cafe chair', facing: 'left' },
  },
  { asset: 'tree', x: 23, y: 12, w: 2, h: 1, solid: true },
  { asset: 'bookshelf', x: 13, y: 3, w: 2, h: 1, solid: true },
  { asset: 'whiteboard', x: 13, y: 1, w: 2, h: 1, solid: true },
  { asset: 'whiteboard', x: 28, y: 1, w: 2, h: 1, solid: true },
  { asset: 'aquarium', x: 8, y: 11, w: 2, h: 1, solid: true },
  { asset: 'water-cooler', x: 15, y: 11, w: 1, h: 1, solid: true },
  { asset: 'desk-plain', x: 7, y: 18, w: 2, h: 2, solid: true },
  { asset: 'plant-small', x: 1, y: 1, w: 1, h: 1, solid: true },
  { asset: 'plant-tall', x: 29, y: 3, w: 1, h: 1, solid: true },
  { asset: 'plant-tall', x: 28, y: 9, w: 1, h: 1, solid: true },
  { asset: 'plant-small', x: 1, y: 21, w: 1, h: 1, solid: true },
  { asset: 'plant-tall', x: 23, y: 18, w: 1, h: 1, solid: true },
  { asset: 'plant-small', x: 29, y: 18, w: 1, h: 1, solid: true },
  { asset: 'window', x: 4, y: 0, w: 2, h: 1, layer: 'world' },
  { asset: 'window', x: 20, y: 0, w: 2, h: 1, layer: 'world' },
  { asset: 'plant-small', x: 29, y: 14, w: 1, h: 1, solid: true },
  {
    id: 'farm-entry',
    asset: 'rug',
    x: 26,
    y: 12,
    w: 2,
    h: 2,
    interaction: { kind: 'game', label: 'Farm', gameId: 'qq-farm' },
  },
]

const withDefaultInteraction = (object: LobbyObject): LobbyObject => {
  if (object.interaction || object.asset === 'window') return object
  const reading = object.asset === 'bookshelf'
  return {
    ...object,
    interaction: {
      kind: 'reaction' as const,
      label: reading ? 'Browse books' : 'Water plant',
      text: reading ? 'Reading a book' : 'Taking care of the garden',
      action: reading ? 'reading' : 'watering',
      durationMs: 4000,
    },
  }
}

const officeMap = (entries: readonly LobbyStatue[] = lobbyStatues): LobbyLayout => {
  const statues = statueObjects(entries)
  return {
    rows: buildOfficeCells(statues.length > 0),
    floors: { c: 'floor-carpet', m: 'floor-meeting', l: 'floor-lounge', g: 'floor-grass' },
    portals: {
      F: { id: 'qq-farm', label: 'Farm' },
      W: { id: 'scene-artwork', label: 'Art workshop' },
      B: { id: 'personal-base', label: 'My base' },
    },
    spawnPoints: Array.from({ length: 15 }, (_, index) => ({
      x: 12 + (index % 5),
      y: 7 + Math.floor(index / 5),
    })),
    objects: [
      ...[...buildDeskObjects(), ...buildSharedObjects()].map(withDefaultInteraction),
      ...statues,
    ],
    zones: [
      { label: 'Product team', x: 1, y: 1, w: 14, h: 1 },
      { label: 'CX team', x: 17, y: 1, w: 13, h: 1 },
      { label: 'Lounge', x: 1, y: 10, w: 8, h: 1 },
      { label: 'Cafe', x: 11, y: 10, w: 9, h: 1 },
      { label: 'Garden', x: 22, y: 10, w: 8, h: 1 },
      { label: 'Art workshop', x: 1, y: 16, w: 8, h: 1 },
      { label: 'PvP arena', x: ARENA.x, y: ARENA.y, w: ARENA.w, h: ARENA.h },
      { label: 'Personal bases', x: 23, y: 16, w: 7, h: 1 },
    ],
  }
}

export { officeMap }
