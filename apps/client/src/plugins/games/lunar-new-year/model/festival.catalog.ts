const PRIZE_TIER_IDS = ['jackpot', 'first', 'second', 'third', 'fourth', 'lucky'] as const

type PrizeTierId = (typeof PRIZE_TIER_IDS)[number]

interface PrizeTier {
  readonly id: PrizeTierId
  readonly label: string
  readonly icon: string
  readonly weight: number
  readonly payout: number
  readonly oddsText: string
}

const PRIZE_TOTAL_WEIGHT = 1000

const PRIZE_TIERS: readonly PrizeTier[] = [
  {
    id: 'jackpot',
    label: '特等獎 · 財神降臨',
    icon: '🏆',
    weight: 2,
    payout: 888_888,
    oddsText: '0.2%',
  },
  {
    id: 'first',
    label: '頭獎 · 金玉滿堂',
    icon: '🧧',
    weight: 13,
    payout: 8_888,
    oddsText: '1.3%',
  },
  {
    id: 'second',
    label: '二獎 · 花開富貴',
    icon: '🏮',
    weight: 45,
    payout: 1_888,
    oddsText: '4.5%',
  },
  {
    id: 'third',
    label: '三獎 · 大吉大利',
    icon: '🍊',
    weight: 120,
    payout: 388,
    oddsText: '12%',
  },
  {
    id: 'fourth',
    label: '四獎 · 步步高升',
    icon: '✨',
    weight: 320,
    payout: 168,
    oddsText: '32%',
  },
  {
    id: 'lucky',
    label: '幸運獎 · 恭喜發財',
    icon: '🎋',
    weight: 500,
    payout: 68,
    oddsText: '50%',
  },
] as const

const RED_PACKET_MODE_IDS = ['lucky', 'equal'] as const

type RedPacketMode = (typeof RED_PACKET_MODE_IDS)[number]

const RED_PACKET_AMOUNT_PRESETS = [88, 168, 666, 888, 1_888] as const

const RED_PACKET_COUNT_PRESETS = [3, 5, 8, 10] as const

const RED_PACKET_GREETING_PRESETS = [
  '恭喜發財，利是逗來！',
  '身體健康，萬事勝意！',
  '新年快樂，零 Bug 上線！',
  '龍馬精神，財源滾滾！',
] as const

const prizeTierById = (tierId: PrizeTierId): PrizeTier =>
  PRIZE_TIERS.find((tier) => tier.id === tierId) ?? PRIZE_TIERS[PRIZE_TIERS.length - 1]

export {
  PRIZE_TIERS,
  PRIZE_TIER_IDS,
  PRIZE_TOTAL_WEIGHT,
  RED_PACKET_AMOUNT_PRESETS,
  RED_PACKET_COUNT_PRESETS,
  RED_PACKET_GREETING_PRESETS,
  RED_PACKET_MODE_IDS,
  prizeTierById,
}
export type { PrizeTier, PrizeTierId, RedPacketMode }
