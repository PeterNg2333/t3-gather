import type { BoardThemeId } from '../model/game.dto.ts'

interface BoardThemePalette {
  readonly pixelInk: number
  readonly tableBg: number
  readonly tablePlank: number
  readonly tablePlankAlt: number
  readonly tableGrain: number
  readonly tableGlow: number
  readonly tableBorder: number
  readonly brassStud: number
  readonly frameShadow: number
  readonly frameOuter: number
  readonly frameInner: number
  readonly gold: number
  readonly goldBright: number
  readonly goldSoft: number
  readonly boardSurface: number
  readonly boardBorder: number
  readonly tileStroke: number
  readonly buildReadyDot: number
  readonly mortgagedOverlay: number
  readonly goArrow: number
  readonly jailBar: number
  readonly jailBg: number
  readonly deckChest: number
  readonly deckChance: number
  readonly diceTrayFill: number
  readonly diceTrayRim: number
  readonly diceTrayIdle: number
  readonly ivory: number
  readonly ivoryEdge: number
  readonly pipRed: number
  readonly pipDark: number
  readonly rainOverlay: number
  readonly rainDrop: number
  readonly houseFill: number
  readonly houseStroke: number
  readonly hotelFill: number
  readonly hotelStroke: number
}

const BOARD_PALETTE: BoardThemePalette = {
  pixelInk: 0x3b2b1d,
  tableBg: 0xdcc7a4,
  tablePlank: 0xcab085,
  tablePlankAlt: 0xd5be96,
  tableGrain: 0xc2a67a,
  tableGlow: 0xf4ead6,
  tableBorder: 0x9c7b4f,
  brassStud: 0xe8b954,
  frameShadow: 0x3b2b1d,
  frameOuter: 0x6b4423,
  frameInner: 0x9c6838,
  gold: 0xc99646,
  goldBright: 0xd97706,
  goldSoft: 0xfef3c7,
  boardSurface: 0xe2f0e4,
  boardBorder: 0x2f4f42,
  tileStroke: 0x3b2b1d,
  buildReadyDot: 0x16a34a,
  mortgagedOverlay: 0x475569,
  goArrow: 0xc82333,
  jailBar: 0x9a3412,
  jailBg: 0xfde2c4,
  deckChest: 0x1d4ed8,
  deckChance: 0xc2410c,
  diceTrayFill: 0x1e644c,
  diceTrayRim: 0xe5a93c,
  diceTrayIdle: 0x3b6e5c,
  ivory: 0xfffdf7,
  ivoryEdge: 0xd1c5ae,
  pipRed: 0xc81e1e,
  pipDark: 0x1f2933,
  rainOverlay: 0x2c4a66,
  rainDrop: 0xe0f2fe,
  houseFill: 0x16a34a,
  houseStroke: 0x14532d,
  hotelFill: 0xdc2626,
  hotelStroke: 0x7f1d1d,
}

const AVENGERS_BOARD_PALETTE: BoardThemePalette = {
  pixelInk: 0x0f172a,
  tableBg: 0x111d3a,
  tablePlank: 0x17284f,
  tablePlankAlt: 0x142244,
  tableGrain: 0x233b6e,
  tableGlow: 0x38bdf8,
  tableBorder: 0x38bdf8,
  brassStud: 0xfacc15,
  frameShadow: 0x050b18,
  frameOuter: 0x1a2e5c,
  frameInner: 0x28478a,
  gold: 0xf5b82e,
  goldBright: 0xfacc15,
  goldSoft: 0xbae6fd,
  boardSurface: 0xe3f4fc,
  boardBorder: 0x1d4ed8,
  tileStroke: 0x1e293b,
  buildReadyDot: 0x22c55e,
  mortgagedOverlay: 0x334155,
  goArrow: 0xe03131,
  jailBar: 0x1e3a8a,
  jailBg: 0xe0e7ff,
  deckChest: 0x0284c7,
  deckChance: 0xdc2626,
  diceTrayFill: 0x1e3a8a,
  diceTrayRim: 0xfacc15,
  diceTrayIdle: 0x334155,
  ivory: 0xffffff,
  ivoryEdge: 0xcbd5e1,
  pipRed: 0xe03131,
  pipDark: 0x0f172a,
  rainOverlay: 0x4c1d95,
  rainDrop: 0xfde047,
  houseFill: 0x0ea5e9,
  houseStroke: 0x0369a1,
  hotelFill: 0xe03131,
  hotelStroke: 0x7f1d1d,
}

const TILE_FILLS: Readonly<Record<string, number>> = {
  go: 0xe6f6e8,
  jail: 0xfef1df,
  'free-parking': 0xfef6d8,
  'go-to-jail': 0xfde6e4,
  chance: 0xfff5ec,
  chest: 0xeef4ff,
  tax: 0xf1f3f5,
  railroad: 0xebf5f4,
  utility: 0xf2f0ff,
  default: 0xfffdf7,
}

const AVENGERS_TILE_FILLS: Readonly<Record<string, number>> = {
  go: 0xdcfce7,
  jail: 0xe0e7ff,
  'free-parking': 0xfef9c3,
  'go-to-jail': 0xfee2e2,
  chance: 0xfff1f2,
  chest: 0xe0f2fe,
  tax: 0xf1f5f9,
  railroad: 0xecfeff,
  utility: 0xf3e8ff,
  default: 0xffffff,
}

const SPECIAL_BADGES: Readonly<Record<string, { readonly sym: string; readonly color: string }>> = {
  chance: { sym: '?', color: '#c2410c' },
  chest: { sym: 'T3', color: '#1d4ed8' },
  railroad: { sym: 'MTR', color: '#0f766e' },
  utility: { sym: 'PWR', color: '#4f46e5' },
  tax: { sym: 'TAX', color: '#475569' },
}

const AVENGERS_SPECIAL_BADGES: Readonly<
  Record<string, { readonly sym: string; readonly color: string }>
> = {
  chance: { sym: '∞', color: '#dc2626' },
  chest: { sym: 'S', color: '#0284c7' },
  railroad: { sym: 'JET', color: '#1d4ed8' },
  utility: { sym: 'ARC', color: '#7c3aed' },
  tax: { sym: 'TAX', color: '#475569' },
}

const BOARD_TEXT_COLORS = {
  dark: '#1f2933',
  muted: '#52606d',
  go: '#b91c1c',
  goBonus: '#15803d',
  pot: '#92400e',
  jail: '#9a3412',
  crash: '#991b1b',
  gold: '#fef3c7',
  ivory: '#fffdf7',
  positive: '#15803d',
  negative: '#dc2626',
} as const

const paletteForTheme = (theme: BoardThemeId): BoardThemePalette =>
  theme === 'avengers' ? AVENGERS_BOARD_PALETTE : BOARD_PALETTE

const tileFillsForTheme = (theme: BoardThemeId): Readonly<Record<string, number>> =>
  theme === 'avengers' ? AVENGERS_TILE_FILLS : TILE_FILLS

const specialBadgesForTheme = (
  theme: BoardThemeId,
): Readonly<Record<string, { readonly sym: string; readonly color: string }>> =>
  theme === 'avengers' ? AVENGERS_SPECIAL_BADGES : SPECIAL_BADGES

export {
  AVENGERS_BOARD_PALETTE,
  AVENGERS_SPECIAL_BADGES,
  AVENGERS_TILE_FILLS,
  BOARD_PALETTE,
  BOARD_TEXT_COLORS,
  SPECIAL_BADGES,
  TILE_FILLS,
  paletteForTheme,
  specialBadgesForTheme,
  tileFillsForTheme,
}
export type { BoardThemePalette }
