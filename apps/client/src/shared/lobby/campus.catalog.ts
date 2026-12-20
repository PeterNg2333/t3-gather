import type { LobbyObject } from './layout.dto.ts'

const CAMPUS_SURFACES = [
  { material: 'deck', x: 3, y: 14, w: 7, h: 4 },
  { material: 'paving', x: 10, y: 16, w: 4, h: 2 },
  { material: 'paving', x: 18, y: 20, w: 3, h: 2 },
  { material: 'paving', x: 26, y: 20, w: 2, h: 2 },
  { material: 'paving', x: 36, y: 16, w: 3, h: 2 },
  { material: 'paving', x: 39, y: 16, w: 3, h: 2 },
  { material: 'paving', x: 39, y: 20, w: 2, h: 5 },
  { material: 'paving', x: 41, y: 23, w: 3, h: 2 },
] as const

const DIRECTIONS = new Map([
  ['warp-boulevard', '←  Farm · Cards'],
  ['warp-cottages', 'My Base  →'],
  ['warp-arena', '↓  Arena'],
  ['warp-office', '↑  Office 777'],
  ['warp-west-plaza', 'Plaza  →'],
  ['warp-east-plaza', '←  Plaza'],
])

const campusSign = (object: LobbyObject): string | undefined => {
  if (object.asset === 'warp-signpost' && object.interaction?.kind === 'warp')
    return DIRECTIONS.get(object.id ?? '')
  if (object.interaction?.kind === 'game') return object.interaction.label
}

export { CAMPUS_SURFACES, campusSign }
