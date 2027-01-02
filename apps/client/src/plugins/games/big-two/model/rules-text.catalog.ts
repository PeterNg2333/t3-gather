import { formatCoins } from './coins.helper.ts'
import { MAX_SEATS, MIN_SEATS, POINT_LIMITS, TIMING, WEAK_HAND } from './constants.ts'
import { coverPoints, multiplierFor } from './scoring.helper.ts'
import type { BigTwoOptions } from './table.dto.ts'

interface RuleSection {
  id: string
  title: string
  lines: readonly string[]
}

const RULE_OPTION_TEXTS = {
  straightOrder: {
    aceHigh: '蛇用啤牌次序：10-J-Q-K-A 最大，A-2-3-4-5 最細。',
    hk: '蛇用香港次序：A-2-3-4-5 最大，3-4-5-6-7 最細。',
    noLowAce: '蛇用 big2.win 次序：J-Q-K-A-2 最大，A-2-3-4-5 唔算蛇。',
  },
  flushCompare: {
    rankFirst: '花：先比最大嗰隻牌，再由第二大比到第五隻。全部一樣先比花色。',
    suitFirst: '花：先比花色，再由大到細比點數。',
  },
  firstLead: {
    winnerLeads:
      '第一局：有階磚3（♦3）嗰家行頭，要連 ♦3 一齊出。之後每局：上局贏家行頭，出乜都得。',
    diamond3Always: '每局：有階磚3（♦3）嗰家行頭，第一手要連 ♦3 一齊出。',
  },
  passLocksRound: {
    false: 'Pass 咗之後，同一輪再輪到你仍然可以出牌。',
    true: 'Pass 咗之後，要等呢輪完先可以再出牌。',
  },
  lastCardMode: {
    off: 'Last Card 只係提示，唔使頂大，亦冇包。',
    block: '下家 Last Card 嗰陣，如果你出單張，就要頂大（出你最大嗰張）。',
    penalty: '下家 Last Card 嗰陣，出單張唔頂大，輸咗要包晒其他輸家（包）。',
  },
  chaoTable: {
    standard: '計分：剩 1–9 張 ×1，剩 10–12 張 ×2（雙炒），剩 13 張 ×4（四炒）。',
    wide: '計分：剩 1–7 張 ×1，8–9 張 ×2（雙炒），10–12 張 ×3（三炒），13 張 ×4（四炒）。',
  },
  settlement: {
    winnerTakes: '結算：贏家通食。每個輸家按自己嘅分數俾錢贏家。',
    pairwise: '結算：每兩家之間按分數差找數。',
  },
  direction: {
    ccw: '逆時針輪流出牌。',
    cw: '順時針輪流出牌。',
  },
  noFinishOnSpade2: {
    false: '最後一張出咩都得，包括單張葵扇2（♠2）。',
    true: '唔可以用單張葵扇2（♠2）做最後一張出晒。',
  },
  dragonWins: {
    false: '一條龍（3 至 2 每隻點數各一張）冇即勝。',
    true: '一條龍（3 至 2 每隻點數各一張）即刻贏。',
  },
  twosLeftDouble: {
    false: '輸家手上剩 2 唔會加倍。',
    true: '輸家手上每剩一隻 2，分數加倍。',
  },
  bigHandLeftDouble: {
    false: '輸家手上剩大牌唔會加倍。',
    true: '輸家手上剩四條或者同花順，分數加倍。',
  },
  finishBonus: {
    false: '贏家最後一手唔會令分數加倍。',
    true: '用 2、四條或者同花順出晒，所有輸家分數加倍。',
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
  `${points} 分 = ${formatCoins(points * pointValue)} 金幣`

const buildRulesSections = (
  pointValue: number,
  options: BigTwoOptions,
  reconnectMs: number = TIMING.reconnectMs,
): RuleSection[] => {
  const cover = coverPoints(options)
  const minBuyIn = cover * pointValue
  const examples = [3, 10, 13].map((cards) => {
    const points = multiplierFor(cards, options) * cards
    return `剩 ${cards} 張 = ${points} 分（呢張枱即係 ${coin(points, pointValue)}）`
  })
  return [
    {
      id: 'table',
      title: '呢張枱',
      lines: [
        `每分 ${formatCoins(pointValue)} 金幣（可以設 ${formatCoins(POINT_LIMITS.min)}–${formatCoins(POINT_LIMITS.max)}）。`,
        `買入：${formatCoins(minBuyIn)} 至 ${formatCoins(minBuyIn * 10)} 金幣（最多輸 ${cover} 分嘅 1 至 10 倍）。`,
        `每手限時 ${TIMING.turnMs / 1000} 秒。斷線重連時間 ${reconnectMs / 1000} 秒。`,
      ],
    },
    {
      id: 'cards',
      title: '牌嘅大細',
      lines: [
        '點數由細到大：3 < 4 < 5 < 6 < 7 < 8 < 9 < 10 < J < Q < K < A < 2（弟）。',
        '花色由細到大：♦ 階磚 < ♣ 梅花 < ♥ 紅心 < ♠ 葵扇。',
        '先比點數，點數一樣先比花色。階磚3（♦3）最細，葵扇2（♠2）最大。',
      ],
    },
    {
      id: 'plays',
      title: '牌型',
      lines: [
        '單張：任何一張牌。例如 ♠2。',
        '一對：兩張同點數。先比點數，再比對入面較大嗰隻花色。例如 ♥K♠K 大過 ♦K♣K。',
        '三條：三張同點數，比點數。例如 8-8-8。',
        '五張牌型由細到大：蛇 < 花 < 俘虜 < 四條 < 同花順。',
        '淨係四張唔出得，四條要搭多一張。同樣張數先可以比。',
        '花例子：先比點數嘅話，♥2-J-7-5-3 大過 ♠A-J-10-7-6。俘虜例子：8-8-8-3-3 大過 7-7-7-A-A。',
      ],
    },
    {
      id: 'straights',
      title: '蛇',
      lines: [
        '呢張枱嘅蛇由細到大：',
        'A-2-3-4-5 < 2-3-4-5-6 < 3-4-5-6-7 < 4-5-6-7-8 < 5-6-7-8-9 < 6-7-8-9-10 < 7-8-9-10-J < 8-9-10-J-Q < 9-10-J-Q-K < 10-J-Q-K-A。',
        'J-Q-K-A-2 呢類兜圈唔算蛇。點數一樣就比頭隻牌嘅花色。最大係葵扇 10-J-Q-K-A 同花順。',
      ],
    },
    {
      id: 'flow',
      title: '點樣玩',
      lines: [
        `${MIN_SEATS} 至 ${MAX_SEATS} 個人玩，每人 13 張牌。邊個最快出晒手上啲牌就贏。`,
        `${WEAK_HAND.name}：派完牌，如果有人冇 A（煙）、冇 2（Dee），而且 J、Q、K（公）加埋得 ${WEAK_HAND.maxFaces} 隻或者以下，就會自動攤牌，重新派過，唔使俾錢。就算有四條或者同花順都要重派，最多連續重派 ${WEAK_HAND.maxRedeals} 次。`,
        '唔夠四個人嘅話，派剩嘅牌會蓋住唔用。如果冇人攞到階磚3（♦3），就由上局贏家或者 1 號位玩家行頭，第一手出乜都得。',
        '輪到你，就要出同樣張數（1、2、3 或 5 張）而且更大嘅牌，或者叫 Pass。',
        '其他玩家全部連續 Pass，呢輪就完。最後出牌嗰家話事，出乜牌型都得。話事嗰陣唔可以 Pass。',
        '有玩家得返 1 張牌，佢個位會顯示 Last Card，牌局照玩。',
        ...optionNote(options),
      ],
    },
    {
      id: 'scoring',
      title: '計分',
      lines: [
        '輸家每剩一張牌輸 1 分。剩 10–12 張雙炒（×2），剩 13 張四炒（×4）。',
        ...examples,
        '例子：三個輸家剩 3、10 同 13 張，就要俾 3 + 20 + 52 = 75 分贏家。',
        `每分 ${formatCoins(pointValue)} 金幣，即係贏家收 ${formatCoins(75 * pointValue)} 金幣。`,
      ],
    },
    {
      id: 'drops',
      title: '斷線同散枱',
      lines: [
        `有玩家離開牌枱超過 ${TIMING.graceMs / 1000} 秒，全枱牌局會暫停。`,
        `暫停期間計時停低。佢喺 ${reconnectMs / 1000} 秒內返嚟，就由同一手繼續。`,
        '如果佢冇返嚟，今局作廢，各人枱面錢還原到開局前，然後散枱。',
        '枱主可以喺等人或者兩局之間散枱。散枱之後各人喺大堂收返自己嘅枱面錢。',
        '連續 3 手自動出牌，就當斷線處理。',
      ],
    },
  ]
}

export { RULE_OPTION_TEXTS, buildRulesSections, optionNote }
export type { RuleSection }
