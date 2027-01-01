import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DECK_SIZE, HAND_SIZE, TIMING, WEAK_HAND } from '@/plugins/games/big-two/model/constants.ts'
import {
  expireCrypto,
  locksDone,
  pendingStep,
  playCards,
  readHand,
  shuffleDeck,
  startGame,
  unlockCards,
} from '@/plugins/games/big-two/model/game.reducer.ts'
import { pauseGame } from '@/plugins/games/big-two/model/pause.reducer.ts'
import { StaleActionError } from '@/plugins/games/big-two/model/table.reducer.ts'
import { readTable, type Game, type TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { checkHand, isWeakHand } from '@/plugins/games/big-two/model/weak-hand.reducer.ts'
import { WeakHandPop } from '@/plugins/games/big-two/view/WeakHandPop.tsx'
import {
  C,
  KeyRing,
  actor,
  runCrypto,
  seatedTable,
  seededRandom,
  totalReserves,
} from './big-two.fixture.ts'

const WEAK = [
  C('3', 'c'),
  C('3', 'h'),
  C('4', 'h'),
  C('5', 's'),
  C('6', 'd'),
  C('7', 'c'),
  C('7', 'h'),
  C('8', 'h'),
  C('9', 's'),
  C('9', 'c'),
  C('10', 'd'),
  C('10', 'c'),
  C('Q', 'h'),
]
const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'] as const
const DRAGONS = (['d', 's', 'c', 'h'] as const).map((suit) => RANKS.map((rank) => C(rank, suit)))

const NOT_WEAK_CARDS = Array.from(
  { length: DECK_SIZE },
  (_, index) => DECK_SIZE - 1 - index,
).filter((card) => !WEAK.includes(card))
const STRONG = [0, 1, 2].map((hand) => NOT_WEAK_CARDS.filter((_, index) => index % 3 === hand))

const swap = (from: number, to: number) => WEAK.map((card) => (card === from ? to : card))

const fill = (hands: readonly (readonly number[])[]) => {
  const used = new Set(hands.flat())
  const rest = Array.from({ length: DECK_SIZE }, (_, card) => card).filter(
    (card) => !used.has(card),
  )
  return [...hands.flat(), ...rest]
}

const uidsOf = (table: TableState) => table.game?.players.map((player) => player.uid) ?? []

const gameOf = (table: TableState): Game => {
  if (!table.game) throw new Error('No game')
  return table.game
}

const started = (uids: readonly string[], lastWinner: string | null) =>
  startGame(
    { ...seatedTable(Object.fromEntries(uids.map((uid) => [uid, 5_200]))), lastWinner },
    actor(uids[0], 2_000),
  )

const shuffled = (start: TableState, ring: KeyRing, hands: readonly (readonly number[])[]) => {
  const identity = Array.from({ length: DECK_SIZE }, (_, index) => index)
  return uidsOf(start).reduce(
    (table, uid, index) =>
      shuffleDeck(
        table,
        actor(uid, 2_000),
        ring.key(uid, table.gameNo),
        index ? identity : fill(hands),
      ),
    start,
  )
}

const unlocked = (start: TableState, ring: KeyRing, uids = uidsOf(start)) =>
  uids.reduce(
    (table, uid) => unlockCards(table, actor(uid, 2_000), ring.key(uid, table.gameNo)),
    start,
  )

const dealt = (
  uids: readonly string[],
  hands: readonly (readonly number[])[],
  lastWinner: string | null = null,
) => {
  const ring = new KeyRing(seededRandom(7))
  return { ring, table: unlocked(shuffled(started(uids, lastWinner), ring, hands), ring) }
}

const check = (table: TableState, ring: KeyRing, uid: string, now = 2_500) =>
  checkHand(table, actor(uid, now), ring.key(uid, table.gameNo))

const FOUR = ['a', 'b', 'c', 'd']

describe('isWeakHand', () => {
  it('counts one Q without an A or a 2 as weak', () => {
    expect(isWeakHand(WEAK)).toBe(true)
  })

  it('allows at most two J, Q, or K cards', () => {
    expect(isWeakHand(swap(C('Q', 'h'), C('8', 'd')))).toBe(true)
    expect(isWeakHand(swap(C('3', 'c'), C('K', 's')))).toBe(true)
    expect(isWeakHand(swap(C('3', 'c'), C('K', 's')).with(1, C('J', 'd')))).toBe(false)
  })

  it('is never weak with an A or a 2', () => {
    expect(isWeakHand(swap(C('3', 'c'), C('A', 'd')))).toBe(false)
    expect(isWeakHand(swap(C('3', 'c'), C('2', 'd')))).toBe(false)
  })

  it('counts a low four of a kind as weak and ignores an incomplete hand', () => {
    const fours = (['d', 'c', 'h', 's'] as const).map((suit) => C('3', suit))
    const nines = (['d', 'c', 'h', 's'] as const).map((suit) => C('9', suit))
    expect(isWeakHand([...fours, ...nines, ...WEAK.slice(2, 7)])).toBe(true)
    expect(isWeakHand(WEAK.slice(1))).toBe(false)
    expect(isWeakHand([])).toBe(false)
  })
})

describe('automatic weak hand redeal', { timeout: 30_000 }, () => {
  it('shows the weak hand, starts a fresh deal, and moves no coins', () => {
    const { table, ring } = dealt(FOUR, [STRONG[0], WEAK])
    expect(pendingStep(table, 'b')).toBe('check')
    const afterA = check(dealt(FOUR, [WEAK]).table, ring, 'a')
    expect(afterA.gameNo).toBe(2)
    const next = check(table, ring, 'b')
    const game = gameOf(next)
    expect(next.gameNo).toBe(2)
    expect(game.no).toBe(2)
    expect(game.phase).toBe('shuffle')
    expect(game.redealOf).toEqual({ uid: 'b', cards: [...WEAK].sort((x, y) => x - y) })
    expect(game.redeals).toBe(1)
    expect(game.plays).toEqual([])
    expect(game.diamond3Declared).toEqual({})
    expect(game.deck.every((card) => card.locks.length === 0)).toBe(true)
    expect(game.mustIncludeDiamond3).toBe(true)
    expect(totalReserves(next)).toBe(totalReserves(table))
    expect(next.log.at(-1)).toContain('第 1 局：B 雙公無煙Dee')
    expect(next.log.at(-1)).toContain('Q♥')
    expect(readTable(JSON.parse(JSON.stringify(next)))).toEqual(next)
  })

  it('deals the new game with new keys and ends with no weak hand', () => {
    const random = seededRandom(21)
    const ring = new KeyRing(random)
    const table = unlocked(shuffled(started(FOUR, null), ring, [STRONG[0], WEAK]), ring)
    const live = runCrypto(check(table, ring, 'b'), ring, random)
    expect(gameOf(live).phase).toBe('play')
    expect(locksDone(gameOf(live))).toBe(true)
    for (const uid of FOUR) {
      expect(readHand(live, uid, ring.key(uid, 1))).toBeNull()
      const hand = readHand(live, uid, ring.key(uid, live.gameNo))?.map((entry) => entry.card) ?? []
      expect(hand).toHaveLength(HAND_SIZE)
      expect(isWeakHand(hand)).toBe(false)
    }
  })

  it('waits for every hand check in later games, then lets the last winner lead', () => {
    const { table: start, ring } = dealt(FOUR, DRAGONS, 'c')
    expect(gameOf(start).phase).toBe('deal')
    let table = start
    for (const uid of ['d', 'a', 'c']) {
      table = check(table, ring, uid)
      expect(gameOf(table).phase).toBe('deal')
      expect(pendingStep(table, uid)).toBeNull()
      expect(() => check(table, ring, uid)).toThrow(StaleActionError)
    }
    expect(() =>
      playCards(table, actor('c'), [DRAGONS[2][0]], [2 * HAND_SIZE], DRAGONS[2]),
    ).toThrow(StaleActionError)
    table = check(table, ring, 'b')
    expect(gameOf(table).phase).toBe('play')
    expect(gameOf(table).toAct).toBe(2)
    expect(gameOf(table).diamond3Declared).toEqual({})
    expect(readTable(JSON.parse(JSON.stringify(table)))).toEqual(table)
  })

  it('redeals in a later game even when the weak hand is checked last', () => {
    const { table, ring } = dealt(FOUR, [STRONG[0], STRONG[1], WEAK], 'a')
    const strong = ['a', 'b'].reduce((state, uid) => check(state, ring, uid), table)
    const next = check(strong, ring, 'c')
    expect(next.gameNo).toBe(2)
    expect(next.lastWinner).toBe('a')
    expect(gameOf(next).mustIncludeDiamond3).toBe(false)
    expect(() => checkHand(next, actor('d', 2_600), ring.key('d', 1))).toThrow(StaleActionError)
  })

  it.each([2, 3])('redeals at a table with %i players and keeps the empty seats', (count) => {
    const uids = FOUR.slice(0, count)
    const { table, ring } = dealt(uids, [STRONG[0], WEAK], 'a')
    const next = check(table, ring, 'b')
    expect(gameOf(next).redealOf?.uid).toBe('b')
    expect(uidsOf(next)).toEqual(uids)
    expect(next.seats.filter((seat) => seat !== null)).toHaveLength(count)
  })

  it('rejects a wrong key, a paused table, and a spectator', () => {
    const { table, ring } = dealt(FOUR, [STRONG[0], WEAK], 'a')
    expect(() => checkHand(table, actor('b'), ring.key('c', 1))).toThrow('呢部機解唔到你啲牌。')
    const paused = pauseGame(table, actor('a', 2_100), 'c', 'presence')
    expect(() => check(paused, ring, 'b')).toThrow(StaleActionError)
    expect(pendingStep(table, 'spectator')).toBeNull()
    expect(() => checkHand(table, actor('spectator'), ring.key('b', 1))).toThrow(StaleActionError)
  })

  it('stops redealing after the consecutive redeal cap and lets play start', () => {
    const { table, ring } = dealt(FOUR, [STRONG[0], WEAK])
    const capped: TableState = {
      ...table,
      game: { ...gameOf(table), redeals: WEAK_HAND.maxRedeals },
    }
    const afterAll = FOUR.reduce((state, uid) => check(state, ring, uid), capped)
    expect(afterAll.gameNo).toBe(table.gameNo)
    expect(gameOf(afterAll).phase).toBe('play')
    const later = dealt(FOUR, [STRONG[0], WEAK], 'a')
    const laterCapped: TableState = {
      ...later.table,
      game: { ...gameOf(later.table), redeals: WEAK_HAND.maxRedeals },
    }
    const laterPlay = FOUR.reduce((state, uid) => check(state, later.ring, uid), laterCapped)
    expect(laterPlay.gameNo).toBe(later.table.gameNo)
    expect(gameOf(laterPlay).phase).toBe('play')
    expect(gameOf(laterPlay).toAct).toBe(0)
  })

  it('voids the game without moving coins when a player never checks the hand', () => {
    const { table } = dealt(FOUR, DRAGONS, 'a')
    const deadline = gameOf(table).deadline
    expect(deadline).toBe(2_000 + TIMING.cryptoTurnMs)
    expect(expireCrypto(table, actor('a', deadline - 1))).toBe(table)
    const done = expireCrypto(table, actor('a', deadline))
    expect(gameOf(done).phase).toBe('done')
    expect(totalReserves(done)).toBe(totalReserves(table))
  })
})

describe('a table with a player on the version without hand checks', { timeout: 30_000 }, () => {
  const asOldVersion = (table: TableState): TableState => {
    const game = { ...gameOf(table) }
    delete game.handCheck
    delete game.redealOf
    delete game.redeals
    return { ...table, game }
  }

  it('starts play at once in later games so that the table never hangs', () => {
    const ring = new KeyRing(seededRandom(7))
    const ready = shuffled(started(FOUR, 'a'), ring, [STRONG[0], WEAK])
    for (const oldAt of [0, 1, 2]) {
      const before = unlocked(ready, ring, FOUR.slice(0, oldAt + 1))
      const table = unlocked(asOldVersion(before), ring, FOUR.slice(oldAt + 1))
      expect(gameOf(table).phase).toBe('play')
      expect(gameOf(table).toAct).toBe(0)
    }
  })

  it('still redeals for an updated player in a ♦3 game', () => {
    const { table, ring } = dealt(FOUR, [STRONG[0], WEAK])
    const next = check(asOldVersion(table), ring, 'b')
    expect(gameOf(next).redealOf?.uid).toBe('b')
  })
})

describe('WeakHandPop', () => {
  const redealt = () => {
    const { table, ring } = dealt(FOUR, [STRONG[0], WEAK])
    return check(table, ring, 'b')
  }
  const render = (table: TableState, uid: string) =>
    renderToStaticMarkup(createElement(WeakHandPop, { table, uid }))
  const text = (markup: string) => markup.replace(/<[^>]*>/g, '')

  it('shows the rule name, the player, and the 13 cards to every viewer', () => {
    const table = redealt()
    const others = render(table, 'a')
    expect(text(others)).toContain('雙公無煙Dee')
    expect(text(others)).toContain('B 得 1 隻公，冇煙冇Dee')
    expect(text(others)).toContain('紅心Q')
    expect(others.match(/big-two-redeal-card/g)).toHaveLength(HAND_SIZE)
    expect(others.match(/data-face="true"/g)).toHaveLength(1)
    expect(text(render(table, 'b'))).toContain('你 得 1 隻公')
  })

  it('stays empty without a redeal, after the first play, and after the game', () => {
    const table = redealt()
    const game = gameOf(table)
    const played = { ...game, plays: [{ uid: 'a', cards: [0], positions: [0] }] }
    expect(text(render(asPlain(table), 'a'))).toBe('')
    expect(text(render({ ...table, game: { ...played, phase: 'play' } }, 'a'))).toBe('')
    expect(text(render({ ...table, game: { ...game, phase: 'done' } }, 'a'))).toBe('')
    expect(text(render({ ...table, game: null }, 'a'))).toBe('')
  })
})

const asPlain = (table: TableState): TableState => ({
  ...table,
  game: { ...gameOf(table), redealOf: undefined },
})
