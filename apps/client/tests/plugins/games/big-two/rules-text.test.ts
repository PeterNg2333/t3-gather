import { describe, expect, it } from 'vitest'
import { DEFAULT_OPTIONS, POINT_LIMITS, TIMING } from '@/plugins/games/big-two/model/constants.ts'
import {
  RULE_OPTION_TEXTS,
  buildRulesSections,
  optionNote,
} from '@/plugins/games/big-two/model/rules-text.catalog.ts'
import { coverCoins, coverPoints } from '@/plugins/games/big-two/model/scoring.helper.ts'
import type { BigTwoOptions } from '@/plugins/games/big-two/model/table.dto.ts'

const O: BigTwoOptions = { ...DEFAULT_OPTIONS }

describe('big two rules text', () => {
  it('has text for every option value in the option catalog', () => {
    for (const [key, values] of Object.entries(RULE_OPTION_TEXTS)) {
      expect(Object.keys(values).length).toBeGreaterThan(0)
      for (const line of Object.values(values)) {
        expect(typeof line).toBe('string')
        expect(line.trim().length).toBeGreaterThan(0)
        expect(key.length).toBeGreaterThan(0)
      }
    }
    expect(optionNote(O)).toHaveLength(Object.keys(RULE_OPTION_TEXTS).length)
  })

  it('builds all table rule sections without empty lines', () => {
    const sections = buildRulesSections(10, O)
    expect(sections.map((section) => section.id)).toEqual([
      'table',
      'cards',
      'plays',
      'straights',
      'flow',
      'scoring',
      'drops',
    ])
    for (const section of sections) {
      expect(section.title.length).toBeGreaterThan(0)
      expect(section.lines.length).toBeGreaterThan(0)
      for (const line of section.lines) expect(line.trim().length).toBeGreaterThan(0)
    }
  })

  it('lists every fixed v1 rule and the live table values', () => {
    const text = buildRulesSections(10, O)
      .flatMap((section) => section.lines)
      .join('\n')
    expect(text).toContain('Point value: 10 coins per point')
    expect(text).toContain(`allowed ${POINT_LIMITS.min}–${POINT_LIMITS.max}`)
    const min = coverCoins(10, O)
    expect(text).toContain(`Buy-in: ${min} to ${min * 10} coins`)
    expect(text).toContain(`${TIMING.turnMs / 1000} seconds`)
    expect(text).toContain(`${TIMING.reconnectMs / 1000} seconds`)
    expect(text).toContain('Rank low to high: 3 < 4')
    expect(text).toContain('♦ 階磚 < ♣ 梅花 < ♥ 紅心 < ♠ 葵扇')
    expect(text).toContain('Single 單張')
    expect(text).toContain('Pair 一對')
    expect(text).toContain('Triple 三條')
    expect(text).toContain(
      'straight 蛇 < flush 花 < full house 俘虜 < four of a kind 四條 < straight flush 同花順',
    )
    expect(text).toContain('Four cards alone are illegal')
    expect(text).toContain('10-J-Q-K-A')
    expect(text).toContain('A-2-3-4-5')
    expect(text).toContain('Wraps such as J-Q-K-A-2 are not straights')
    expect(text).toContain('Three passes in a row end the round')
    expect(text).toContain('You cannot pass when you lead')
    expect(text).toContain('Last Card')
    expect(text).toContain('13 cards left = 52 points (52 points = 520 coins at this table)')
    expect(text).toContain('3 + 20 + 52 = 75 points')
    expect(text).toContain('750 coins')
    expect(text).toContain('Last Card is a badge only')
    expect(text).toContain('winner takes all')
    expect(text).toContain('Turns run anticlockwise')
    expect(text).toContain('no instant win')
    expect(text).toContain('no 包 penalty')
    expect(text).toContain('3 automatic moves')
    expect(text).toContain('pauses the game for everyone')
    expect(text).toContain('collects their own stack')
  })

  it('includes the selected option text for every option value', () => {
    const cases: { key: keyof typeof RULE_OPTION_TEXTS; options: Partial<BigTwoOptions> }[] = [
      { key: 'straightOrder', options: { straightOrder: 'hk' } },
      { key: 'straightOrder', options: { straightOrder: 'noLowAce' } },
      { key: 'flushCompare', options: { flushCompare: 'suitFirst' } },
      { key: 'firstLead', options: { firstLead: 'diamond3Always' } },
      { key: 'passLocksRound', options: { passLocksRound: true } },
      { key: 'lastCardMode', options: { lastCardMode: 'block' } },
      { key: 'lastCardMode', options: { lastCardMode: 'penalty' } },
      { key: 'chaoTable', options: { chaoTable: 'wide' } },
      { key: 'settlement', options: { settlement: 'pairwise' } },
      { key: 'direction', options: { direction: 'cw' } },
      { key: 'noFinishOnSpade2', options: { noFinishOnSpade2: true } },
      { key: 'dragonWins', options: { dragonWins: true } },
      { key: 'twosLeftDouble', options: { twosLeftDouble: true } },
      { key: 'bigHandLeftDouble', options: { bigHandLeftDouble: true } },
      { key: 'finishBonus', options: { finishBonus: true } },
    ]
    for (const item of cases) {
      const options: BigTwoOptions = { ...O, ...item.options }
      const text = buildRulesSections(5, options)
        .flatMap((section) => section.lines)
        .join('\n')
      const selected = item.options[item.key]
      const line =
        RULE_OPTION_TEXTS[item.key][
          String(selected) as keyof (typeof RULE_OPTION_TEXTS)[typeof item.key]
        ]
      expect(line).toBeDefined()
      expect(text).toContain(line)
    }
  })

  it('recomputes examples and default option lines with the supplied reconnect time', () => {
    const text = buildRulesSections(2, O, 90_000)
      .flatMap((section) => section.lines)
      .join('\n')
    expect(text).toContain('Reconnect time: 90 seconds')
    expect(text).toContain('within 90 seconds')
    expect(text).toContain('13 cards left = 52 points (52 points = 104 coins at this table)')
    expect(coverPoints(O)).toBe(52)
  })
})
