import { paintLandscape } from './landscape.catalog.ts'
import { ARENA, ARENA_ROWS } from '@/shared/lobby/arena/arena.helper.ts'
import type { LobbyLayout, LobbyObject } from '@/shared/lobby/layout.dto.ts'
import { LOBBY_CONFIG } from './constants.ts'
import {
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
} from './office-layout.catalog.ts'

const withDefaultInteraction = (object: LobbyObject): LobbyObject => {
  if (object.interaction || object.id?.startsWith('window-box-')) return object
  const reading = object.asset === 'bookshelf'
  const plant = [
    'plant-tall',
    'plant-small',
    'flower-planter',
    'bamboo',
    'tree',
    'cherry-tree',
  ].includes(object.asset)
  if (!plant && !reading) return object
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

const officeMap = (): LobbyLayout => {
  const { width, height } = LOBBY_CONFIG
  const cells = Array.from({ length: height }, () => Array<string>(width).fill('.'))
  const plants = paintLandscape(cells)
  const fills = [
    { x: 0, y: 0, w: width, h: 1, symbol: '#' },
    { x: 0, y: height - 1, w: width, h: 1, symbol: '#' },
    { x: 0, y: 0, w: 1, h: height, symbol: '#' },
    { x: width - 1, y: 0, w: 1, h: height, symbol: '#' },
    ...OFFICE_FILLS,
    ...CAMPUS_FILLS,
  ]
  for (const { x, y, w, h, symbol } of fills) {
    for (let row = y; row < y + h; row += 1) {
      cells[row].fill(symbol, x, x + w)
    }
  }
  ARENA_ROWS.forEach((row, index) => {
    cells[ARENA.y + index].splice(ARENA.x, row.length, ...row)
  })
  const desks: LobbyObject[] = OFFICE_DESK_SPECS.flatMap((desk) => [
    {
      id: desk.id,
      asset: desk.asset,
      x: desk.x,
      y: desk.y,
      w: 2,
      h: 1,
      solid: true,
      interaction: { kind: 'seat', label: desk.label, facing: 'up', action: 'working' },
    },
    {
      id: desk.chairId,
      asset: 'chair',
      layer: 'world',
      x: desk.x,
      y: desk.y + 1,
      w: 1,
      h: 1,
      interaction: { kind: 'seat', label: 'Desk chair', facing: 'up', action: 'working' },
    },
  ])
  return {
    rows: cells.map((row) => row.join('')),
    floors: WORLD_FLOORS,
    portals: WORLD_PORTALS,
    spawnPoints: SPAWN_POINTS,
    objects: [
      ...OFFICE_INTERIOR_OBJECTS,
      ...desks,
      ...PLAZA_AND_WING_OBJECTS,
      ...PERIMETER_NATURE_OBJECTS,
      ...plants,
    ].map(withDefaultInteraction),
    zones: CAMPUS_ZONES,
  }
}

export { officeMap }
