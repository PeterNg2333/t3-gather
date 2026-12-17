import { POINT_LIMITS, TIMING } from './constants.ts'
import { coverPoints, multiplierFor } from './scoring.helper.ts'
import type { BigTwoOptions } from './table.dto.ts'

interface RuleSection {
  id: string
  title: string
  lines: readonly string[]
}

const RULE_OPTION_TEXTS = {
  straightOrder: {
    aceHigh: 'Straights use poker order: 10-J-Q-K-A is the biggest and A-2-3-4-5 is the smallest.',
    hk: 'Straights use Hong Kong order: A-2-3-4-5 is the biggest and 3-4-5-6-7 is the smallest.',
    noLowAce: 'Straights use big2.win order: J-Q-K-A-2 is the biggest and A-2-3-4-5 is illegal.',
  },
  flushCompare: {
    rankFirst:
      'Flush: compare the highest rank first, then the second highest down to the fifth. Suit breaks a full tie.',
    suitFirst: 'Flush: compare the suit first, then ranks from highest to lowest.',
  },
  firstLead: {
    winnerLeads:
      'Game 1: the holder of ♦3 leads and must include ♦3. Later games: the last winner leads any legal play.',
    diamond3Always: 'Every game: the holder of ♦3 leads and the first play must include ♦3.',
  },
  passLocksRound: {
    false: 'A player who passes can play again when the turn comes back in the same round.',
    true: 'A player who passes cannot play again until the round ends.',
  },
  lastCardMode: {
    off: 'Last Card is a badge only. There is no 頂大 requirement and no 包 penalty.',
    block:
      'When the next player has Last Card, you must play your biggest single if you play a single.',
    penalty:
      'When the next player has Last Card, failing to play your biggest single can make you pay for all losers (包).',
  },
  chaoTable: {
    standard: 'Scoring: 1–9 cards left ×1, 10–12 cards left ×2 (雙炒), 13 cards left ×4 (四炒).',
    wide: 'Scoring: 1–7 cards left ×1, 8–9 ×2, 10–12 ×3, 13 ×4 (四炒).',
  },
  settlement: {
    winnerTakes: 'Settlement: winner takes all. Each loser pays the winner their own points.',
    pairwise: 'Settlement: every pair of players settles the difference in points (收Place).',
  },
  direction: {
    ccw: 'Turns run anticlockwise.',
    cw: 'Turns run clockwise.',
  },
  noFinishOnSpade2: {
    false: 'You can finish on any last card, including a single ♠2.',
    true: 'You cannot finish on a single ♠2 as your last card.',
  },
  dragonWins: {
    false: '一條龍 (one card of every rank) has no instant win.',
    true: '一條龍 (one card of every rank) wins at once.',
  },
  twosLeftDouble: {
    false: 'Twos left in a losing hand do not double the score.',
    true: 'Each 2 left in a losing hand doubles that loser’s points.',
  },
  bigHandLeftDouble: {
    false: 'A big hand left in a losing hand does not double the score.',
    true: 'A four of a kind or straight flush left in a losing hand doubles that loser’s points.',
  },
  finishBonus: {
    false: 'The winner’s last play does not double the score.',
    true: 'Finishing with a 2, four of a kind or straight flush doubles all losses.',
  },
} as const

const optionNote = (options: BigTwoOptions): string[] => [
  RULE_OPTION_TEXTS.straightOrder[options.straightOrder],
  RULE_OPTION_TEXTS.flushCompare[options.flushCompare],
  RULE_OPTION_TEXTS.firstLead[options.firstLead],
  RULE_OPTION_TEXTS.passLocksRound[String(options.passLocksRound) as 'false' | 'true'],
  RULE_OPTION_TEXTS.lastCardMode[options.lastCardMode],
  RULE_OPTION_TEXTS.chaoTable[options.chaoTable],
  RULE_OPTION_TEXTS.settlement[options.settlement],
  RULE_OPTION_TEXTS.direction[options.direction],
  RULE_OPTION_TEXTS.noFinishOnSpade2[String(options.noFinishOnSpade2) as 'false' | 'true'],
  RULE_OPTION_TEXTS.dragonWins[String(options.dragonWins) as 'false' | 'true'],
  RULE_OPTION_TEXTS.twosLeftDouble[String(options.twosLeftDouble) as 'false' | 'true'],
  RULE_OPTION_TEXTS.bigHandLeftDouble[String(options.bigHandLeftDouble) as 'false' | 'true'],
  RULE_OPTION_TEXTS.finishBonus[String(options.finishBonus) as 'false' | 'true'],
]

const coin = (points: number, pointValue: number) =>
  `${points} points = ${points * pointValue} coins`

const buildRulesSections = (
  pointValue: number,
  options: BigTwoOptions,
  reconnectMs: number = TIMING.reconnectMs,
): RuleSection[] => {
  const cover = coverPoints(options)
  const minBuyIn = cover * pointValue
  const examples = [3, 10, 13].map((cards) => {
    const points = multiplierFor(cards, options) * cards
    return `${cards} cards left = ${points} points (${coin(points, pointValue)} at this table)`
  })
  return [
    {
      id: 'table',
      title: 'This table',
      lines: [
        `Point value: ${pointValue} coins per point (allowed ${POINT_LIMITS.min}–${POINT_LIMITS.max}).`,
        `Buy-in: ${minBuyIn} to ${minBuyIn * 10} coins (1× to 10× the worst loss of ${cover} points).`,
        `Turn timer: ${TIMING.turnMs / 1000} seconds. Reconnect time: ${reconnectMs / 1000} seconds.`,
      ],
    },
    {
      id: 'cards',
      title: 'Card order',
      lines: [
        'Rank low to high: 3 < 4 < 5 < 6 < 7 < 8 < 9 < 10 < J < Q < K < A < 2 (弟).',
        'Suit low to high: ♦ 階磚 < ♣ 梅花 < ♥ 紅心 < ♠ 葵扇.',
        'Rank comes first. Suit only breaks a tie. ♦3 is the smallest card and ♠2 is the biggest.',
      ],
    },
    {
      id: 'plays',
      title: 'Legal plays',
      lines: [
        'Single 單張: any 1 card. Example: ♠2.',
        'Pair 一對: 2 cards of the same rank. Compare rank, then the higher suit in the pair. Example: ♥K♠K beats ♦K♣K.',
        'Triple 三條: 3 cards of the same rank. Compare rank. Example: 8-8-8.',
        'Five-card hands low to high: straight 蛇 < flush 花 < full house 俘虜 < four of a kind 四條 < straight flush 同花順.',
        'Four cards alone are illegal. A four of a kind needs a fifth card. Only plays with the same number of cards compare.',
        'Flush example: ♥2-J-7-5-3 beats ♠A-J-10-7-6 when rank is compared first. Full house example: 8-8-8-3-3 beats 7-7-7-A-A.',
      ],
    },
    {
      id: 'straights',
      title: 'Straights',
      lines: [
        'Straight order low to high for this table:',
        'A-2-3-4-5 < 2-3-4-5-6 < 3-4-5-6-7 < 4-5-6-7-8 < 5-6-7-8-9 < 6-7-8-9-10 < 7-8-9-10-J < 8-9-10-J-Q < 9-10-J-Q-K < 10-J-Q-K-A.',
        'Wraps such as J-Q-K-A-2 are not straights. When ranks tie, compare the suit of the key card. Biggest possible hand: ♠10-J-Q-K-A straight flush.',
      ],
    },
    {
      id: 'flow',
      title: 'How a game runs',
      lines: [
        '4 players get 13 cards each. Goal: play all your cards first (出晒).',
        'On your turn, play a higher group with the same number of cards (1, 2, 3 or 5), or pass (唔要 / 過).',
        'Three passes in a row end the round. The last player who played leads a new round with any group. You cannot pass when you lead.',
        'The next player has 1 card: their seat shows Last Card 報到. The game plays on.',
        ...optionNote(options),
      ],
    },
    {
      id: 'scoring',
      title: 'Scoring',
      lines: [
        'Losers pay 1 point per card left. 10–12 cards double (雙炒), 13 cards ×4 (四炒).',
        ...examples,
        'Worked example: losers with 3, 10 and 13 cards pay 3 + 20 + 52 = 75 points to the winner.',
        `At ${pointValue} coins per point, that example moves ${75 * pointValue} coins to the winner.`,
      ],
    },
    {
      id: 'drops',
      title: 'Drops and room end',
      lines: [
        `A player who leaves the table for more than ${TIMING.graceMs / 1000} seconds pauses the game for everyone.`,
        `Turn timers stop during a pause. If the player returns within ${reconnectMs / 1000} seconds, play continues from the same turn.`,
        'If they do not return, the current game is cancelled, stacks return to their values before the game, and the room ends.',
        'The room host can end the room while waiting or between games. Every player then collects their own stack from the lobby.',
        'After 3 automatic moves in a row, a player is treated as dropped.',
      ],
    },
  ]
}

export { RULE_OPTION_TEXTS, buildRulesSections, optionNote }
export type { RuleSection }
