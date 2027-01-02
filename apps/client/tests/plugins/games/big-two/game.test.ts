import { describe, expect, it } from 'vitest'
import { DIAMOND3, cardValue } from '@/plugins/games/big-two/model/cards.catalog.ts'
import { DECK_SIZE, HAND_SIZE, TIMING } from '@/plugins/games/big-two/model/constants.ts'
import {
  applyAutoMove,
  cancelVoid,
  expireCrypto,
  locksDone,
  pendingStep,
  playCards,
  readHand,
  revealKey,
  startGame,
  type OwnCard,
} from '@/plugins/games/big-two/model/game.reducer.ts'
import { isActive } from '@/plugins/games/big-two/model/table.reducer.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import {
  createKeyStore,
  type StorageLike,
} from '@/plugins/games/big-two/session/key-store.helper.ts'
import {
  KeyRing,
  actor,
  dealGame,
  manualTable,
  seatedTable,
  seededRandom,
  totalReserves,
} from './big-two.fixture.ts'

const memoryStorage = (): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>()
  return {
    data,
    get length() {
      return data.size
    },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

const UIDS = ['alice', 'bob', 'cara', 'dan']

const setupDeal = (seed = 7, pointValue = 10) => {
  const random = seededRandom(seed)
  const ring = new KeyRing(random)
  const table = dealGame(
    seatedTable(Object.fromEntries(UIDS.map((uid) => [uid, 5_200])), 1_000, pointValue),
    ring,
    random,
  )
  const hands = Object.fromEntries(
    UIDS.map((uid) => [uid, readHand(table, uid, ring.key(uid, table.gameNo)) ?? []]),
  ) as Record<string, OwnCard[]>
  return { random, ring, table, hands }
}

const playFromHand = (
  table: TableState,
  hands: Record<string, OwnCard[]>,
  uid: string,
  card: number,
  now = 3_000,
) => {
  const own = hands[uid]
  const found = own.find((entry) => entry.card === card)
  if (!found) throw new Error(`${uid} does not hold card ${card}`)
  const next = playCards(
    table,
    actor(uid, now),
    [card],
    [found.position],
    own.map((entry) => entry.card),
  )
  hands[uid] = own.filter((entry) => entry.card !== card)
  return next
}

const quickFinish = (
  table: TableState,
  hands: Record<string, OwnCard[]>,
  targetCounts: number[],
) => {
  const game = table.game
  if (!game) throw new Error('No game')
  const leader = game.toAct ?? 0
  const uid = game.players[leader].uid
  const staged: TableState = {
    ...table,
    game: {
      ...game,
      players: game.players.map((player, index) => ({
        ...player,
        cardCount: index === leader ? 1 : (targetCounts[index] ?? player.cardCount),
      })),
    },
  }
  return playFromHand(staged, hands, uid, DIAMOND3)
}

describe('big two hidden deal', { timeout: 20_000 }, () => {
  it('shuffles, unlocks, and declares ♦3 automatically through all crypto steps', () => {
    const random = seededRandom(3)
    const ring = new KeyRing(random)
    const table = seatedTable(Object.fromEntries(UIDS.map((uid) => [uid, 5_200])), 1_000, 10)
    expect(startGame(table, actor('alice', 2_000)).game?.phase).toBe('shuffle')
    const dealt = dealGame(table, ring, random)
    expect(dealt.game?.phase).toBe('play')
    expect(dealt.game?.deck).toHaveLength(DECK_SIZE)
    expect(
      locksDone(
        dealt.game ??
          (() => {
            throw new Error('no game')
          })(),
      ),
    ).toBe(true)
    const holder = UIDS.find((uid) =>
      readHand(dealt, uid, ring.key(uid, 1))?.some((entry) => entry.card === DIAMOND3),
    )
    expect(holder).toBeDefined()
    expect(dealt.game?.diamond3Holder).toBe(holder)
    const holderIndex = UIDS.indexOf(holder ?? '')
    expect(dealt.game?.toAct).toBe(holderIndex)
    expect(dealt.game?.leader).toBe(holderIndex)
    expect(dealt.game?.mustIncludeDiamond3).toBe(true)
    expect(dealt.game?.diamond3Declared).toEqual(
      Object.fromEntries(UIDS.map((uid) => [uid, uid === holder])),
    )
    expect(pendingStep(dealt, 'alice')).toBeNull()
  })

  it('lets each player decode only their own 13 cards, covering all 52 cards once', () => {
    const { table, ring, hands } = setupDeal(11)
    const allCards = UIDS.flatMap((uid) => hands[uid].map((entry) => entry.card))
    expect(allCards).toHaveLength(52)
    expect(new Set(allCards).size).toBe(52)
    for (const uid of UIDS) {
      expect(hands[uid]).toHaveLength(HAND_SIZE)
      expect(new Set(hands[uid].map((entry) => entry.card)).size).toBe(HAND_SIZE)
      expect(table.game?.deck.every((card) => card.c !== undefined)).toBe(true)
      const otherKey = ring.key(UIDS.find((other) => other !== uid) ?? 'bob', 1)
      expect(readHand(table, uid, otherKey)).toBeNull()
    }
    expect(table.game?.deck.some((card) => card.locks.length !== 1)).toBe(false)
    expect(table.game?.deck.some((card) => card.c.length > 10)).toBe(true)
    expect(table.game?.deck.every((card) => /^[0-9a-f]+$/.test(card.c))).toBe(true)
  })

  it('resumes the same hand after reload from the local key store', () => {
    const { table, ring, hands } = setupDeal(13)
    const storage = memoryStorage()
    const before = createKeyStore(seededRandom(1), storage)
    expect(before.get('table-1', 1)).toBeNull()
    const { gameNo } = table
    storage.setItem(`big-two:key:table-1:${gameNo}`, ring.key('alice', gameNo).toString(16))
    const reloaded = createKeyStore(seededRandom(2), storage)
    const key = reloaded.get('table-1', gameNo)
    expect(key).toBe(ring.key('alice', gameNo))
    expect(hands.alice).toHaveLength(HAND_SIZE)
    expect(readHand(table, 'alice', key ?? 0n)).toEqual(hands.alice)
    expect(readHand(table, 'alice', key ?? 0n)?.map((entry) => entry.card)).toEqual(
      hands.alice.map((entry) => entry.card),
    )
  })

  it('excludes played cards from the decoded hand', () => {
    const { table, ring, hands } = setupDeal(17)
    const leader = table.game?.toAct ?? 0
    const uid = UIDS[leader]
    expect(hands[uid].some((entry) => entry.card === DIAMOND3)).toBe(true)
    const played = playFromHand(table, hands, uid, DIAMOND3)
    expect(played.game?.plays).toHaveLength(1)
    const decoded = readHand(played, uid, ring.key(uid, 1))
    expect(decoded).toHaveLength(HAND_SIZE - 1)
    expect(decoded?.some((entry) => entry.card === DIAMOND3)).toBe(false)
  })

  it('settles a game after all four keys are revealed and stacks change by the score', () => {
    const { table, ring, hands } = setupDeal(19)
    const finished = quickFinish(table, hands, [0, 3, 10, 13])
    expect(finished.game?.phase).toBe('scoring')
    expect(finished.game?.winner).toBe(UIDS[table.game?.toAct ?? 0])
    let scoring = finished
    UIDS.forEach((uid, index) => {
      scoring = revealKey(scoring, actor(uid, 4_000 + index), ring.key(uid, 1))
    })
    expect(scoring.game?.phase).toBe('done')
    expect(scoring.game?.results).toHaveLength(4)
    const winner = scoring.lastWinner ?? ''
    expect(winner).toBe(UIDS[table.game?.toAct ?? 0])
    const results = scoring.game?.results ?? []
    expect(results.reduce((sum, result) => sum + result.coins, 0)).toBe(0)
    const before = table.seats.reduce((sum, seat) => sum + (seat?.stack ?? 0), 0)
    expect(totalReserves(scoring)).toBe(before)
    expect(scoring.history).toHaveLength(1)
    expect(scoring.game?.deck).toEqual([])
    expect(scoring.game?.keys).toEqual({})
    const winnerSeat = before >= 0 ? scoring.seats.find((seat) => seat?.uid === winner) : null
    expect(winnerSeat?.stack).toBeGreaterThan(5_200)
  })

  it('voids the game and restores stacks when a published play does not match the deck', () => {
    const { table, ring, hands } = setupDeal(23)
    const finished = quickFinish(table, hands, [0, 3, 10, 13])
    const game = finished.game
    if (!game) throw new Error('No game')
    const offender = game.plays[0].uid
    const tampered: TableState = {
      ...finished,
      seats: finished.seats.map((seat) => (seat ? { ...seat, stack: 9_999 } : seat)),
      game: {
        ...game,
        plays: game.plays.map((play, index) =>
          index === 0 && play.cards
            ? { ...play, cards: [cardValue(play.cards[0]) === 0 ? 1 : 0] }
            : play,
        ),
      },
    }
    let scoring = tampered
    UIDS.forEach((uid, index) => {
      scoring = revealKey(scoring, actor(uid, 4_000 + index), ring.key(uid, 1))
    })
    expect(scoring.game?.phase).toBe('done')
    expect(scoring.game?.results).toEqual([])
    expect(scoring.game?.summary).toMatch(/核牌唔過/)
    expect(scoring.game?.summary).toContain(offender.toUpperCase())
    expect(scoring.seats.map((seat) => seat?.stack)).toEqual([5_200, 5_200, 5_200, 5_200])
    expect(scoring.lastWinner).toBeNull()
    expect(totalReserves(scoring)).toBe(20_800)
  })

  it('cancels a deal when the crypto deadline passes and restores stacks', () => {
    const started = startGame(
      seatedTable(Object.fromEntries(UIDS.map((uid) => [uid, 5_200])), 1_000),
      actor('alice', 2_000),
    )
    const table: TableState = {
      ...started,
      seats: started.seats.map((seat) => (seat ? { ...seat, stack: 7_000 } : seat)),
      game: started.game ? { ...started.game, deadline: 10_000 } : null,
    }
    expect(expireCrypto(table, actor('alice', 9_999)).game?.phase).toBe('shuffle')
    const expired = expireCrypto(table, actor('alice', 10_000))
    expect(expired.game?.phase).toBe('done')
    expect(expired.game?.summary).toMatch(/派牌超時/)
    expect(expired.seats.map((seat) => seat?.stack)).toEqual([5_200, 5_200, 5_200, 5_200])
  })
})

describe('big two game flow', { timeout: 20_000 }, () => {
  it('refuses to start with fewer than two players or a short stack', () => {
    const one = seatedTable({ alice: 5_200 }, 1_000)
    expect(() => startGame(one, actor('alice'))).toThrow(/等緊玩家/)
    const table = seatedTable({ alice: 5_200, bob: 5_200, cara: 5_200, dan: 5_200 }, 1_000)
    const short: TableState = {
      ...table,
      seats: table.seats.map((seat, index) =>
        index === 0 && seat ? { ...seat, stack: 100 } : seat,
      ),
    }
    expect(() => startGame(short, actor('alice'))).toThrow(/最少要有 520 金幣/)
    expect(() => startGame(table, actor('bob'))).toThrow(/枱主/)
    const started = startGame(table, actor('alice'))
    expect(started.game?.phase).toBe('shuffle')
    expect(started.game?.stacksBefore).toEqual([5_200, 5_200, 5_200, 5_200])
    expect(started.game?.mustIncludeDiamond3).toBe(true)
    expect(isActive(started)).toBe(true)
  })

  it('uses the last winner as leader in later games and does not require ♦3', () => {
    const { table, ring, hands } = setupDeal(31)
    const first = quickFinish(table, hands, [0, 3, 10, 13])
    let scoring = first
    UIDS.forEach((uid, index) => {
      scoring = revealKey(scoring, actor(uid, 4_000 + index), ring.key(uid, 1))
    })
    const winner = scoring.lastWinner ?? ''
    const afterResults: TableState = {
      ...scoring,
      game: scoring.game ? { ...scoring.game, endedAt: 0 } : null,
      updatedAt: TIMING.resultsMs,
    }
    const random = seededRandom(33)
    const next = dealGame(afterResults, ring, random, 10_000)
    expect(next.game?.no).toBe(2)
    expect(next.game?.mustIncludeDiamond3).toBe(false)
    const winnerIndex = UIDS.indexOf(winner)
    expect(next.game?.toAct).toBe(winnerIndex)
    expect(next.game?.leader).toBe(winnerIndex)
    const own = readHand(next, winner, ring.key(winner, 2))
    if (!own) throw new Error('No hand')
    const card = own[0]
    const played = playCards(
      next,
      actor(winner, 11_000),
      [card.card],
      [card.position],
      own.map((entry) => entry.card),
    )
    expect(played.game?.topPlay?.uid).toBe(winner)
  })

  it('restores stacks from stacksBefore on cancelVoid', () => {
    const table = manualTable(
      [
        { uid: 'a', hand: [0, 1, 2], count: 3 },
        { uid: 'b', hand: [4, 5, 6], count: 3 },
        { uid: 'c', hand: [8, 9, 10], count: 3 },
        { uid: 'd', hand: [12, 13, 14], count: 3 },
      ],
      { leader: 0 },
    )
    const drifted: TableState = {
      ...table,
      seats: table.seats.map((seat) => (seat ? { ...seat, stack: 9_000 } : seat)),
    }
    const voided = cancelVoid(
      drifted,
      drifted.game ??
        (() => {
          throw new Error('no')
        })(),
      4_000,
      'Test void',
    )
    expect(voided.game?.phase).toBe('done')
    expect(voided.seats.every((seat) => seat?.stack === 5_200)).toBe(true)
    expect(voided.log[voided.log.length - 1]).toMatch(/Test void/)
  })

  it('increments auto moves on automatic passes and resets them on manual actions', () => {
    const table = manualTable(
      [
        { uid: 'a', hand: [0, 1, 2], count: 3 },
        { uid: 'b', hand: [4, 5, 6], count: 3 },
        { uid: 'c', hand: [8, 9, 10], count: 3 },
        { uid: 'd', hand: [12, 13, 14], count: 3 },
      ],
      { leader: 0 },
    )
    const lead = playCards(table, actor('a', 3_000), [0], [0], [0, 1, 2])
    const ownB: OwnCard[] = [
      { card: 4, position: 13 },
      { card: 5, position: 14 },
      { card: 6, position: 15 },
    ]
    const auto = applyAutoMove(
      { ...lead, game: lead.game ? { ...lead.game, deadline: 2_000 } : null },
      actor('b', 3_000),
      ownB,
    )
    expect(auto.game?.players[1].autoMoves).toBe(1)
    expect(auto.game?.passesInRow).toBe(1)
    const manual = playCards(
      { ...auto, game: auto.game ? { ...auto.game, deadline: 9_000 } : null },
      actor('c', 3_500),
      [8],
      [26],
      [8, 9, 10],
    )
    expect(manual.game?.players[2].autoMoves).toBe(0)
  })
})
