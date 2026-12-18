import { HK_TYCOON_LOCALE_KEY } from './constants.ts'
import type { BoardTileSpec } from './board.catalog.ts'
import type { EventCardSpec } from './cards.catalog.ts'
import {
  EN,
  HOME_STYLE_LABELS,
  PIECE_LABELS,
  TC,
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

const tileName = (locale: HkTycoonLocale, tile: BoardTileSpec): string =>
  locale === 'tc' ? tile.tc : tile.en

const cardLabel = (locale: HkTycoonLocale, card: EventCardSpec): string =>
  locale === 'tc' ? card.tc : card.en

const pieceLabel = (locale: HkTycoonLocale, piece: PieceId): string =>
  locale === 'tc' ? PIECE_LABELS[piece].tc : PIECE_LABELS[piece].en

const homeStyleLabel = (locale: HkTycoonLocale, style: HomeStyleId): string =>
  locale === 'tc' ? HOME_STYLE_LABELS[style].tc : HOME_STYLE_LABELS[style].en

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
  tileName,
  writeHkLocale,
}
export type { HkTycoonLocale }
