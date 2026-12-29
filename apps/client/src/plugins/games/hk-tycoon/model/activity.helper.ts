import { tileById } from './board.catalog.ts'
import { cardById } from './cards.catalog.ts'
import { FREE_PARKING_TILE_ID, HOTEL_LEVEL } from './constants.ts'
import { ownershipOf } from './economy.helper.ts'
import { boardThemeOf, type GameState, type PlayerState, type TileOwnership } from './game.dto.ts'
import {
  explainBuildBlock,
  groupProgressForTile,
  listBuildableTileIds,
  standingsByNetWorth,
  type BuildBlockReason,
  type GroupProgress,
  type StandingEntry,
} from './guidance.helper.ts'
import { cardLabel, formatCash, hkText, tileName, type HkTycoonLocale } from './locale.helper.ts'
import { activePlayerOf } from './turn.reducer.ts'

interface CashDeltaEvent {
  readonly uid: string
  readonly delta: number
  readonly tilePos: number
}

type ActivityTone =
  'roll' | 'buy' | 'rent' | 'card' | 'build' | 'jail' | 'weather' | 'trade' | 'bankrupt' | 'system'

interface ActivityEntry {
  readonly id: string
  readonly tone: ActivityTone
  readonly text: string
}

const computeCashDeltas = (prev: GameState | null, next: GameState): readonly CashDeltaEvent[] => {
  if (!prev || prev.status !== 'playing') return []
  if (next.status !== 'playing' && next.status !== 'finished') return []
  const events: CashDeltaEvent[] = []
  for (const player of next.players) {
    const before = prev.players.find((item) => item.uid === player.uid)
    if (!before) continue
    const delta = player.cash - before.cash
    if (delta !== 0) events.push({ uid: player.uid, delta, tilePos: player.pos })
  }
  return events
}

const pushEntry = (
  out: ActivityEntry[],
  rev: number,
  suffix: string,
  tone: ActivityTone,
  text: string,
): void => {
  out.push({ id: `${rev}:${suffix}`, tone, text })
}

const describeCardAndWeather = (
  out: ActivityEntry[],
  prev: GameState,
  next: GameState,
  locale: HkTycoonLocale,
): void => {
  if (!next.activeCard) return
  if (prev.activeCard?.cardId === next.activeCard.cardId && prev.phase !== 'roll') return
  const card = cardById(next.activeCard.cardId)
  if (!card) return
  const isWeather = card.effect.kind === 'typhoon8' || card.effect.kind === 'rate-hike'
  pushEntry(
    out,
    next.revision,
    'card',
    isWeather ? 'weather' : 'card',
    cardLabel(locale, card, boardThemeOf(next)),
  )
}

const describeLandingOutcome = (
  out: ActivityEntry[],
  prev: GameState,
  next: GameState,
  prevActor: PlayerState,
  nextActor: PlayerState,
  locale: HkTycoonLocale,
): void => {
  const tile = tileById(nextActor.pos)
  const theme = boardThemeOf(next)
  const collectedPot =
    prev.settings.freeParkingPot &&
    prev.pot > 0 &&
    next.pot === 0 &&
    nextActor.pos === FREE_PARKING_TILE_ID
  if (collectedPot) {
    pushEntry(
      out,
      next.revision,
      'pot',
      'system',
      hkText(locale, 'actPotWon', { name: nextActor.name, amount: formatCash(prev.pot) }),
    )
    return
  }
  if (tile.kind === 'tax' && tile.taxAmount) {
    pushEntry(
      out,
      next.revision,
      'tax',
      'rent',
      hkText(locale, 'actTax', {
        name: nextActor.name,
        tile: tileName(locale, tile, theme),
        amount: formatCash(tile.taxAmount),
      }),
    )
    return
  }
  const own = ownershipOf(next, nextActor.pos)
  if (!own || own.ownerUid === nextActor.uid || prevActor.cash <= nextActor.cash) return
  const prevOwner = prev.players.find((item) => item.uid === own.ownerUid)
  const nextOwner = next.players.find((item) => item.uid === own.ownerUid)
  if (!prevOwner || !nextOwner) return
  const rentPaid = nextOwner.cash - prevOwner.cash
  if (rentPaid <= 0) return
  pushEntry(
    out,
    next.revision,
    'rent',
    'rent',
    hkText(locale, 'actRent', {
      name: nextActor.name,
      owner: nextOwner.name,
      tile: tileName(locale, tile),
      amount: formatCash(rentPaid),
    }),
  )
}

const describeRollAndLanding = (
  out: ActivityEntry[],
  prev: GameState,
  next: GameState,
  locale: HkTycoonLocale,
): void => {
  const prevActor = activePlayerOf(prev)
  const nextActor = activePlayerOf(next)
  if (!prevActor || !nextActor || prevActor.uid !== nextActor.uid) return
  const didRoll = prev.phase === 'roll' && next.phase !== 'roll' && next.lastRoll !== null
  if (!didRoll || nextActor.bankrupt || !next.lastRoll) return
  const { d1, d2, isDoubles } = next.lastRoll
  pushEntry(
    out,
    next.revision,
    'roll',
    'roll',
    hkText(locale, isDoubles ? 'actRolledDoubles' : 'actRolled', {
      name: nextActor.name,
      d1,
      d2,
      total: d1 + d2,
    }),
  )
  const stayedFree = prevActor.jailTurns === 0 && nextActor.jailTurns === 0
  const passedGo =
    stayedFree && nextActor.pos < prevActor.pos && next.activeCard?.cardId !== 'ch-back3'
  if (passedGo) {
    pushEntry(
      out,
      next.revision,
      'go',
      'system',
      hkText(locale, 'actPassedGo', { name: nextActor.name }),
    )
  }
  describeCardAndWeather(out, prev, next, locale)
  if (prevActor.jailTurns === 0 && nextActor.jailTurns > 0) {
    pushEntry(
      out,
      next.revision,
      'jail',
      'jail',
      hkText(locale, 'actJail', { name: nextActor.name }),
    )
    return
  }
  describeLandingOutcome(out, prev, next, prevActor, nextActor, locale)
}

const describeTradeOutcome = (
  out: ActivityEntry[],
  prev: GameState,
  next: GameState,
  locale: HkTycoonLocale,
): boolean => {
  const trade = prev.pendingTrade
  if (!trade || next.pendingTrade) return false
  const anyOwnerSwapped = Object.keys(next.owned).some(
    (key) => prev.owned[key] && prev.owned[key].ownerUid !== next.owned[key]?.ownerUid,
  )
  const from = prev.players.find((item) => item.uid === trade.fromUid)
  const to = prev.players.find((item) => item.uid === trade.toUid)
  const nextFrom = next.players.find((item) => item.uid === trade.fromUid)
  const cashMoved = Boolean(from && nextFrom && from.cash !== nextFrom.cash)
  if ((!anyOwnerSwapped && !cashMoved) || !from || !to) return false
  pushEntry(
    out,
    next.revision,
    'trade',
    'trade',
    hkText(locale, 'actTradeDone', { from: from.name, to: to.name }),
  )
  return true
}

const describeSingleOwnedChange = (
  out: ActivityEntry[],
  rev: number,
  key: string,
  prevOwn: TileOwnership | undefined,
  nextOwn: TileOwnership,
  ownerName: string,
  locale: HkTycoonLocale,
  theme: ReturnType<typeof boardThemeOf>,
): void => {
  const tile = tileById(Number(key))
  const label = tileName(locale, tile, theme)
  if (!prevOwn) {
    pushEntry(
      out,
      rev,
      `buy:${key}`,
      'buy',
      hkText(locale, 'actBought', {
        name: ownerName,
        tile: label,
        amount: formatCash(tile.price ?? 0),
      }),
    )
    return
  }
  if (prevOwn.ownerUid !== nextOwn.ownerUid) return
  if (nextOwn.houses > prevOwn.houses) {
    const builtKey = nextOwn.houses >= HOTEL_LEVEL ? 'actBuiltHotel' : 'actBuiltHouse'
    pushEntry(
      out,
      rev,
      `build:${key}`,
      'build',
      hkText(locale, builtKey, { name: ownerName, tile: label }),
    )
  } else if (nextOwn.houses < prevOwn.houses) {
    pushEntry(
      out,
      rev,
      `sell:${key}`,
      'build',
      hkText(locale, 'actSoldHouse', { name: ownerName, tile: label }),
    )
  } else if (!prevOwn.mortgaged && nextOwn.mortgaged) {
    pushEntry(
      out,
      rev,
      `mort:${key}`,
      'build',
      hkText(locale, 'actMortgaged', { name: ownerName, tile: label }),
    )
  } else if (prevOwn.mortgaged && !nextOwn.mortgaged) {
    pushEntry(
      out,
      rev,
      `redeem:${key}`,
      'build',
      hkText(locale, 'actRedeemed', { name: ownerName, tile: label }),
    )
  }
}

const describeOwnedChanges = (
  out: ActivityEntry[],
  prev: GameState,
  next: GameState,
  locale: HkTycoonLocale,
): void => {
  if (describeTradeOutcome(out, prev, next, locale)) return
  for (const [key, nextOwn] of Object.entries(next.owned)) {
    const owner = next.players.find((item) => item.uid === nextOwn.ownerUid)
    if (!owner) continue
    describeSingleOwnedChange(
      out,
      next.revision,
      key,
      prev.owned[key],
      nextOwn,
      owner.name,
      locale,
      boardThemeOf(next),
    )
  }
}

const describeJailRelease = (
  out: ActivityEntry[],
  prev: GameState,
  next: GameState,
  locale: HkTycoonLocale,
): void => {
  const prevActor = activePlayerOf(prev)
  const nextActor = activePlayerOf(next)
  if (!prevActor || !nextActor || prevActor.uid !== nextActor.uid) return
  const sameRollPhase = prev.phase === 'roll' && next.phase === 'roll'
  if (!sameRollPhase || prevActor.jailTurns <= 0 || nextActor.jailTurns !== 0) return
  if (nextActor.jailFreeCards < prevActor.jailFreeCards) {
    pushEntry(
      out,
      next.revision,
      'pass',
      'jail',
      hkText(locale, 'actFreedPass', { name: nextActor.name }),
    )
  } else if (nextActor.cash < prevActor.cash) {
    pushEntry(
      out,
      next.revision,
      'bail',
      'jail',
      hkText(locale, 'actFreedBail', { name: nextActor.name }),
    )
  }
}

const describeJailAndEnd = (
  out: ActivityEntry[],
  prev: GameState,
  next: GameState,
  locale: HkTycoonLocale,
): void => {
  describeJailRelease(out, prev, next, locale)
  for (const player of next.players) {
    const before = prev.players.find((item) => item.uid === player.uid)
    if (before && !before.bankrupt && player.bankrupt) {
      pushEntry(
        out,
        next.revision,
        `bk:${player.uid}`,
        'bankrupt',
        hkText(locale, 'actBankrupt', { name: player.name }),
      )
    }
  }
  if (prev.status !== 'finished' && next.status === 'finished' && next.winnerUid) {
    const winner = next.players.find((item) => item.uid === next.winnerUid)
    if (winner) {
      pushEntry(
        out,
        next.revision,
        'winner',
        'system',
        hkText(locale, 'actWinner', { name: winner.name }),
      )
    }
  }
}

const describeTransition = (
  prev: GameState | null,
  next: GameState,
  locale: HkTycoonLocale,
): readonly ActivityEntry[] => {
  if (!prev || prev.revision === next.revision || next.status === 'lobby') return []
  if (prev.status === 'lobby' && next.status === 'playing') {
    return [{ id: `${next.revision}:start`, tone: 'system', text: hkText(locale, 'actStarted') }]
  }
  if (prev.status !== 'playing') return []
  const out: ActivityEntry[] = []
  describeRollAndLanding(out, prev, next, locale)
  describeOwnedChanges(out, prev, next, locale)
  describeJailAndEnd(out, prev, next, locale)
  return out
}

export {
  computeCashDeltas,
  describeTransition,
  explainBuildBlock,
  groupProgressForTile,
  listBuildableTileIds,
  standingsByNetWorth,
}
export type {
  ActivityEntry,
  ActivityTone,
  BuildBlockReason,
  CashDeltaEvent,
  GroupProgress,
  StandingEntry,
}
