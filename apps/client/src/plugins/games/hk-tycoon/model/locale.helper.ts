import { HK_TYCOON_LOCALE_KEY } from './constants.ts'
import { AVENGERS_TILE_LABELS, type BoardTileSpec } from './board.catalog.ts'
import { AVENGERS_CARD_LABELS, type EventCardSpec } from './cards.catalog.ts'
import {
  EN,
  HOME_STYLE_LABELS,
  PIECE_LABELS,
  TC,
  THEME_LABELS,
  type BoardThemeId,
  type HkTycoonTextKey,
  type HomeStyleId,
  type PieceId,
} from './locale.catalog.ts'

type HkTycoonLocale = 'en' | 'tc'

const hkText = (
  locale: HkTycoonLocale,
  key: HkTycoonTextKey,
  values: Readonly<Record<string, string | number>> = {},
): string =>
  (locale === 'tc' ? TC[key] : EN[key]).replace(/\{(\w+)\}/g, (_, token: string) =>
    String(values[token] ?? `{${token}}`),
  )

const tileName = (
  locale: HkTycoonLocale,
  tile: BoardTileSpec,
  theme: BoardThemeId = 'hk',
): string => {
  if (theme === 'avengers') {
    const themed = AVENGERS_TILE_LABELS[tile.id]
    if (themed) return locale === 'tc' ? themed.tc : themed.en
  }
  return locale === 'tc' ? tile.tc : tile.en
}

const cardLabel = (
  locale: HkTycoonLocale,
  card: EventCardSpec,
  theme: BoardThemeId = 'hk',
): string => {
  if (theme === 'avengers') {
    const themed = AVENGERS_CARD_LABELS[card.id]
    if (themed) return locale === 'tc' ? themed.tc : themed.en
  }
  return locale === 'tc' ? card.tc : card.en
}

const pieceLabel = (locale: HkTycoonLocale, piece: PieceId): string =>
  locale === 'tc' ? PIECE_LABELS[piece].tc : PIECE_LABELS[piece].en

const homeStyleLabel = (locale: HkTycoonLocale, style: HomeStyleId): string =>
  locale === 'tc' ? HOME_STYLE_LABELS[style].tc : HOME_STYLE_LABELS[style].en

const themeLabel = (locale: HkTycoonLocale, theme: BoardThemeId): string =>
  locale === 'tc' ? THEME_LABELS[theme].tc : THEME_LABELS[theme].en

const formatCash = (amount: number): string => {
  const sign = amount < 0 ? '-' : ''
  return `${sign}$${Math.abs(amount).toLocaleString('en-US')}`
}

const readHkLocale = (): HkTycoonLocale => {
  try {
    return globalThis.localStorage?.getItem(HK_TYCOON_LOCALE_KEY) === 'tc' ? 'tc' : 'en'
  } catch {
    return 'en'
  }
}

const writeHkLocale = (locale: HkTycoonLocale): void => {
  try {
    globalThis.localStorage?.setItem(HK_TYCOON_LOCALE_KEY, locale)
  } catch {
    return
  }
}

export {
  cardLabel,
  formatCash,
  hkText,
  homeStyleLabel,
  pieceLabel,
  readHkLocale,
  themeLabel,
  tileName,
  writeHkLocale,
}
export type { HkTycoonLocale }
