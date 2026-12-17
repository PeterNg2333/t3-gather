const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
type Season = (typeof SEASONS)[number]

const CHUNK_SIZE = 8

const REGIONS = [
  ['spring', 'spring', 'spring', 'spring', 'spring', 'winter', 'winter', 'winter'],
  ['spring', 'spring', 'spring', 'spring', 'spring', 'winter', 'winter', 'winter'],
  ['spring', 'spring', 'spring', 'spring', 'autumn', 'autumn', 'autumn', 'autumn'],
  ['spring', 'spring', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'autumn'],
  ['summer', 'summer', 'summer', 'summer', 'summer', 'summer', 'summer', 'summer'],
  ['summer', 'summer', 'summer', 'summer', 'summer', 'summer', 'summer', 'summer'],
] as const satisfies readonly (readonly Season[])[]

const seasonAt = (x: number, y: number): Season => {
  const u = x + 1.2 * Math.sin(y * 0.39) + 0.45 * Math.cos(y * 0.87)
  const v = y + 1.5 + 1.1 * Math.sin(x * 0.32) + 0.55 * Math.cos(x * 0.87)
  const row = Math.max(0, Math.min(REGIONS.length - 1, Math.floor(v / CHUNK_SIZE)))
  const col = Math.max(0, Math.min(REGIONS[row].length - 1, Math.floor(u / CHUNK_SIZE)))
  return REGIONS[row][col]
}

const SEASON_ART = {
  spring: {
    turf: 0xb5d87a,
    grass: [0x82a541, 0x93b74f, 0xacca5b, 0xc3d95e],
    shine: 0xebe78e,
    flecks: [0xffb7bb, 0xfff8ec, 0xffdce4],
    bloom: 0xffede9,
  },
  summer: {
    turf: 0x83bc62,
    grass: [0x619543, 0x7da847, 0x94b94a, 0xaac853],
    shine: 0xdde777,
    flecks: [0xfcdf6c, 0xd1f59c, 0xfffcdb],
    bloom: 0xffec8b,
  },
  autumn: {
    turf: 0xc7b751,
    grass: [0x9d992f, 0xadb239, 0xc0b642, 0xcebf52],
    shine: 0xf5d875,
    flecks: [0xffb244, 0xf88930, 0xef5939],
    bloom: 0xfff5ce,
  },
  winter: {
    turf: 0xd8e7ee,
    grass: [0x849e97, 0x98b7b1, 0xb2cec5, 0xc8dad0],
    shine: 0xffffff,
    flecks: [0xffffff, 0xebfbff, 0xffffff],
    bloom: 0xffffff,
  },
} as const

const effectiveSeasonAt = (
  x: number,
  y: number,
  seasonMap?: Partial<Record<Season, Season>>,
  seasonOverride?: Season,
): Season => {
  if (seasonOverride) return seasonOverride
  const base = seasonAt(x, y)
  return seasonMap?.[base] ?? base
}

export { CHUNK_SIZE, REGIONS, SEASONS, SEASON_ART, effectiveSeasonAt, seasonAt }
export type { Season }
