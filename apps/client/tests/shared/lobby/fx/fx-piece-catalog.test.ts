import { describe, expect, test } from 'vitest'
import catalogFile from '@repo/apps/t3-link/schemas/fx-piece-catalog.v1.json?raw'
import { FX_PIECE_CATALOG, FX_PIECE_GROUPS, FX_THEMES } from '@/shared/lobby/fx/fx-piece.catalog.ts'
import { FX_PIECES } from '@/shared/lobby/fx/fx.constants.ts'

const MIN_PIECES_PER_THEME = 3
const MIN_THEMES_PER_PIECE = 3
const MIN_PIECES_PER_GROUP = 3

const PLAYER_PROMPTS: readonly [string, readonly (typeof FX_THEMES)[number][]][] = [
  ['happy birthday to Sam', ['party', 'joy']],
  ['rainy monday mood', ['weather', 'sadness']],
  ['I closed the big deal', ['money', 'victory']],
  ['coffee break zen', ['calm', 'sleep']],
  ['server is on fire', ['fire', 'tech']],
  ['angry dragon roar', ['anger', 'fire', 'animal']],
  ['snow day', ['winter', 'ice', 'weather']],
  ['ninja dash', ['speed', 'combat']],
  ['haunted office', ['spooky', 'mystery']],
  ['love letter', ['love', 'cute']],
  ['karaoke night', ['music', 'party']],
  ['space cat', ['cosmic', 'animal', 'cute']],
  ['bug fixed at last', ['tech', 'victory', 'joy']],
  ['healing tea', ['heal', 'calm']],
  ['shield up for the review', ['shield']],
  ['earthquake meeting', ['earth', 'power']],
  ['toxic deadline', ['poison', 'dark']],
  ['crowned employee of the month', ['royal', 'victory']],
  ['goal!', ['sport', 'joy']],
  ['angel blessing', ['holy', 'light']],
]

describe('effect piece catalog', () => {
  test('the helper JSON copy matches the shared catalog in order', () => {
    expect(JSON.parse(catalogFile)).toEqual({
      v: 1,
      themes: [...FX_THEMES],
      pieces: FX_PIECES.map((piece) => ({ piece, ...FX_PIECE_CATALOG[piece] })),
    })
  })

  test('every piece has a group, a short look and enough known themes', () => {
    for (const piece of FX_PIECES) {
      const entry = FX_PIECE_CATALOG[piece]
      expect(FX_PIECE_GROUPS).toContain(entry.group)
      expect(entry.look.length).toBeGreaterThan(8)
      expect(entry.look.length).toBeLessThanOrEqual(90)
      expect(entry.themes.length, piece).toBeGreaterThanOrEqual(MIN_THEMES_PER_PIECE)
      expect(new Set(entry.themes).size).toBe(entry.themes.length)
    }
  })

  test.each(FX_THEMES)('theme %s has several pieces to choose from', (theme) => {
    const pieces = FX_PIECES.filter((piece) => FX_PIECE_CATALOG[piece].themes.includes(theme))
    expect(pieces.length).toBeGreaterThanOrEqual(MIN_PIECES_PER_THEME)
  })

  test('every place on screen has several pieces', () => {
    for (const group of FX_PIECE_GROUPS.filter((value) => value !== 'screen'))
      expect(
        FX_PIECES.filter((piece) => FX_PIECE_CATALOG[piece].group === group).length,
        group,
      ).toBeGreaterThanOrEqual(MIN_PIECES_PER_GROUP)
  })

  test.each(PLAYER_PROMPTS)('a player prompt like "%s" maps to many pieces', (_prompt, themes) => {
    const pieces = FX_PIECES.filter((piece) =>
      FX_PIECE_CATALOG[piece].themes.some((theme) => themes.includes(theme)),
    )
    expect(pieces.length).toBeGreaterThanOrEqual(4)
    expect(
      new Set(pieces.map((piece) => FX_PIECE_CATALOG[piece].group)).size,
    ).toBeGreaterThanOrEqual(2)
  })
})
