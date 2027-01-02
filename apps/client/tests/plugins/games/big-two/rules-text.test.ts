import { describe, expect, it } from 'vitest'
import { formatCoins } from '@/plugins/games/big-two/model/coins.helper.ts'
import {
  DEFAULT_OPTIONS,
  POINT_LIMITS,
  TIMING,
  WEAK_HAND,
} from '@/plugins/games/big-two/model/constants.ts'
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
    expect(text).toContain('每分 10 金幣')
    expect(text).toContain(
      `可以設 ${formatCoins(POINT_LIMITS.min)}–${formatCoins(POINT_LIMITS.max)}`,
    )
    const min = coverCoins(10, O)
    expect(text).toContain(`買入：${formatCoins(min)} 至 ${formatCoins(min * 10)} 金幣`)
    expect(text).toContain(`每手限時 ${TIMING.turnMs / 1000} 秒`)
    expect(text).toContain(`斷線重連時間 ${TIMING.reconnectMs / 1000} 秒`)
    expect(text).toContain('點數由細到大：3 < 4')
    expect(text).toContain('♦ 階磚 < ♣ 梅花 < ♥ 紅心 < ♠ 葵扇')
    expect(text).toContain('單張：')
    expect(text).toContain('一對：')
    expect(text).toContain('三條：')
    expect(text).toContain('蛇 < 花 < 俘虜 < 四條 < 同花順')
    expect(text).toContain('淨係四張唔出得')
    expect(text).toContain('10-J-Q-K-A')
    expect(text).toContain('A-2-3-4-5')
    expect(text).toContain('J-Q-K-A-2 呢類兜圈唔算蛇')
    expect(text).toContain('其他玩家全部連續 Pass，呢輪就完')
    expect(text).toContain('2 至 4 個人玩，每人 13 張牌')
    expect(text).toContain(WEAK_HAND.name)
    expect(text).toContain(`最多連續重派 ${WEAK_HAND.maxRedeals} 次`)
    expect(text).toContain('話事嗰陣唔可以 Pass')
    expect(text).toContain('Last Card')
    expect(text).toContain('剩 13 張 = 52 分（呢張枱即係 52 分 = 520 金幣）')
    expect(text).toContain('3 + 20 + 52 = 75 分')
    expect(text).toContain('750 金幣')
    expect(text).toContain('Last Card 只係提示')
    expect(text).toContain('贏家通食')
    expect(text).toContain('逆時針輪流出牌')
    expect(text).toContain('冇即勝')
    expect(text).toContain('亦冇包')
    expect(text).toContain('連續 3 手自動出牌')
    expect(text).toContain('全枱牌局會暫停')
    expect(text).toContain('收返自己嘅枱面錢')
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
    expect(text).toContain('斷線重連時間 90 秒')
    expect(text).toContain('喺 90 秒內返嚟')
    expect(text).toContain('剩 13 張 = 52 分（呢張枱即係 52 分 = 104 金幣）')
    expect(coverPoints(O)).toBe(52)
  })
})
