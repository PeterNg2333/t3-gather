import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DIAMOND3 } from '@/plugins/games/big-two/model/cards.catalog.ts'
import { DECK_SIZE, HAND_SIZE, MIN_SEATS } from '@/plugins/games/big-two/model/constants.ts'
import {
  locksDone,
  passTurn,
  playCards,
  readHand,
  revealKey,
  startGame,
  type OwnCard,
} from '@/plugins/games/big-two/model/game.reducer.ts'
import { legalPlays } from '@/plugins/games/big-two/model/rules.helper.ts'
import {
  openTable,
  sitDown,
  startIssue,
  type Actor,
} from '@/plugins/games/big-two/model/table.reducer.ts'
import { readTable, type TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { roundTrail } from '@/plugins/games/big-two/view/round-trail.helper.ts'
import { SeatBadge } from '@/plugins/games/big-two/view/SeatBadge.tsx'
import { KeyRing, actor, dealGame, seededRandom, totalReserves } from './big-two.fixture.ts'

const seatAt = (seats: Record<string, number>, now = 1_000): TableState => {
  const uids = Object.keys(seats)
  let table = openTable(null, { name: 'Short', pointValue: 10 }, actor(uids[0], now))
  for (const uid of uids) {
    table = sitDown(table, { seat: seats[uid], buyIn: 5_200 }, actor(uid, now))
  }
  return table
}

const deal = (seats: Record<string, number>, seed: number) => {
  const random = seededRandom(seed)
  const ring = new KeyRing(random)
  const table = dealGame(seatAt(seats), ring, random)
  const hands: Record<string, OwnCard[]> = Object.fromEntries(
    Object.keys(seats).map((uid) => [uid, readHand(table, uid, ring.key(uid, table.gameNo)) ?? []]),
  )
  return { table, ring, hands }
}

const holdsDiamond3 = (hands: Record<string, OwnCard[]>) =>
  Object.values(hands).some((hand) => hand.some((entry) => entry.card === DIAMOND3))

const findSeed = (seats: Record<string, number>, wantDiamond3: boolean) => {
  for (let seed = 1; seed < 200; seed += 1) {
    const dealt = deal(seats, seed)
    if (holdsDiamond3(dealt.hands) === wantDiamond3) return dealt
  }
  throw new Error('No seed found.')
}

const step = (table: TableState, hands: Record<string, OwnCard[]>, now: number) => {
  const game = table.game
  if (!game || game.toAct === null) throw new Error('No turn.')
  const uid = game.players[game.toAct].uid
  const own = hands[uid]
  const who: Actor = actor(uid, now)
  const cards = legalPlays(
    game,
    table.options,
    uid,
    own.map((entry) => entry.card),
  )[0]
  if (!cards) return passTurn(table, who)
  const positions = cards.map((card) => own.find((entry) => entry.card === card)?.position ?? -1)
  hands[uid] = own.filter((entry) => !cards.includes(entry.card))
  return playCards(
    table,
    who,
    cards,
    positions,
    own.map((entry) => entry.card),
  )
}

const playOut = (start: TableState, hands: Record<string, OwnCard[]>) => {
  let table = start
  for (let turn = 0; turn < 400 && table.game?.phase === 'play'; turn += 1) {
    table = step(table, hands, 3_000 + turn)
  }
  return table
}

const revealAll = (start: TableState, ring: KeyRing, uids: readonly string[]) =>
  uids.reduce(
    (table, uid, index) => revealKey(table, actor(uid, 9_000 + index), ring.key(uid, table.gameNo)),
    start,
  )

describe('big two with fewer than four players', { timeout: 30_000 }, () => {
  it('needs at least two seated players before the host can start', () => {
    const one = seatAt({ alice: 0 })
    expect(startIssue(one, 1_000)).toBe(`等緊玩家（1/4，最少 ${MIN_SEATS} 人）。`)
    expect(() => startGame(one, actor('alice'))).toThrow(/最少 2 人/)
    const two = sitDown(one, { seat: 2, buyIn: 5_200 }, actor('bob'))
    expect(startIssue(two, 1_000)).toBeNull()
    const started = startGame(two, actor('alice', 2_000))
    expect(started.game?.players.map((player) => player.seat)).toEqual([0, 2])
    expect(started.game?.stacksBefore).toEqual([5_200, 0, 5_200, 0])
    expect(readTable(started)).toEqual(started)
  })

  it('blocks a new player from sitting down while a game is open', () => {
    const started = startGame(seatAt({ alice: 0, bob: 1 }), actor('alice', 2_000))
    expect(() => sitDown(started, { seat: 3, buyIn: 5_200 }, actor('cara'))).toThrow(/呢局玩緊/)
  })

  it('deals 13 hidden cards to each of two players and keeps the other 26 locked', () => {
    const { table, ring, hands } = deal({ alice: 0, bob: 2 }, 5)
    const game = table.game
    if (!game) throw new Error('No game')
    expect(game.phase).toBe('play')
    expect(locksDone(game)).toBe(true)
    expect(hands.alice).toHaveLength(HAND_SIZE)
    expect(hands.bob).toHaveLength(HAND_SIZE)
    const cards = [...hands.alice, ...hands.bob].map((entry) => entry.card)
    expect(new Set(cards).size).toBe(2 * HAND_SIZE)
    const undealt = game.deck.slice(2 * HAND_SIZE)
    expect(undealt).toHaveLength(DECK_SIZE - 2 * HAND_SIZE)
    expect(undealt.every((card) => [...card.locks].sort().join() === 'alice,bob')).toBe(true)
    expect(readHand(table, 'alice', ring.key('bob', 1))).toBeNull()
  })

  it('lets the ♦3 holder lead when ♦3 is dealt among three players', () => {
    const { table, hands } = findSeed({ alice: 0, bob: 1, cara: 3 }, true)
    const holder = Object.keys(hands).find((uid) =>
      hands[uid].some((entry) => entry.card === DIAMOND3),
    )
    expect(table.game?.diamond3Holder).toBe(holder)
    expect(table.game?.mustIncludeDiamond3).toBe(true)
    expect(table.game?.players[table.game.toAct ?? -1]?.uid).toBe(holder)
  })

  it('lets the first seated player lead with any card when nobody holds ♦3', () => {
    const { table } = findSeed({ alice: 0, bob: 1, cara: 3 }, false)
    expect(table.game?.phase).toBe('play')
    expect(table.game?.diamond3Holder).toBeNull()
    expect(table.game?.mustIncludeDiamond3).toBe(false)
    expect(table.game?.toAct).toBe(0)
    expect(table.log.at(-1)).toContain('冇人攞到階磚3')
  })

  it('ends a round after one pass in a two-player game', () => {
    const { table, hands } = deal({ alice: 0, bob: 1 }, 9)
    const opened = step(table, hands, 3_000)
    const leaderUid = opened.game?.topPlay?.uid ?? ''
    const other = opened.game?.players.find((player) => player.uid !== leaderUid)?.uid ?? ''
    const passed = passTurn(opened, actor(other, 3_100))
    expect(passed.game?.topPlay).toBeNull()
    expect(passed.game?.players[passed.game.toAct ?? -1]?.uid).toBe(leaderUid)
    expect(roundTrail(passed.game).size).toBe(0)
  })

  it('plays a full two-player game, verifies both hands, and keeps coins balanced', () => {
    const { table, ring, hands } = deal({ alice: 1, bob: 3 }, 13)
    const before = totalReserves(table)
    const finished = playOut(table, hands)
    expect(finished.game?.phase).toBe('scoring')
    const done = revealAll(finished, ring, ['alice', 'bob'])
    expect(done.game?.phase).toBe('done')
    expect(done.game?.results).toHaveLength(2)
    expect(done.game?.results.reduce((sum, result) => sum + result.coins, 0)).toBe(0)
    expect(totalReserves(done)).toBe(before)
    expect(done.lastWinner).toBe(finished.game?.winner)
    expect(readTable(done)).toEqual(done)
  })

  it('voids the game when a player gives a false ♦3 answer', () => {
    const { table, ring, hands } = findSeed({ alice: 0, bob: 1, cara: 2 }, true)
    const game = table.game
    if (!game) throw new Error('No game')
    const liar = Object.keys(hands).find((uid) => !hands[uid].some((e) => e.card === DIAMOND3))
    if (!liar) throw new Error('No liar')
    const tampered: TableState = {
      ...table,
      game: { ...game, diamond3Declared: { ...game.diamond3Declared, [liar]: true } },
    }
    const done = revealAll(playOut(tampered, hands), ring, ['alice', 'bob', 'cara'])
    expect(done.game?.summary).toMatch(/核牌唔過/)
    expect(done.game?.summary).toContain(liar.toUpperCase())
    expect(done.seats.map((seat) => seat?.stack)).toEqual([5_200, 5_200, 5_200, undefined])
  })

  it('marks the seat of the player to act when the seats have gaps', () => {
    const { table } = deal({ alice: 1, bob: 3 }, 21)
    const game = table.game
    if (!game || game.toAct === null) throw new Error('No turn')
    const actingSeat = game.players[game.toAct].seat
    const render = (index: number) =>
      renderToStaticMarkup(
        createElement(SeatBadge, {
          index,
          position: 'bottom',
          seat: table.seats[index],
          table,
          trail: undefined,
          isMe: false,
          canSit: false,
          clock: 3_000,
          onSit: () => undefined,
        }),
      )
    expect(render(actingSeat)).toContain('aria-current="true"')
    expect(render(actingSeat === 1 ? 3 : 1)).not.toContain('aria-current')
  })
})
