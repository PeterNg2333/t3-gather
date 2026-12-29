type CardDeck = 'chance' | 'chest'

type CardEffect =
  | { readonly kind: 'collect'; readonly amount: number }
  | { readonly kind: 'pay'; readonly amount: number }
  | { readonly kind: 'move-to'; readonly tileId: number; readonly passGo: boolean }
  | { readonly kind: 'move-delta'; readonly steps: number }
  | { readonly kind: 'go-to-jail' }
  | { readonly kind: 'jail-free' }
  | { readonly kind: 'typhoon8'; readonly rounds: number }
  | { readonly kind: 'rate-hike'; readonly rounds: number }
  | { readonly kind: 'pay-each'; readonly amount: number }
  | { readonly kind: 'collect-each'; readonly amount: number }
  | { readonly kind: 'repairs'; readonly perHouse: number; readonly perHotel: number }

interface EventCardSpec {
  readonly id: string
  readonly deck: CardDeck
  readonly en: string
  readonly tc: string
  readonly effect: CardEffect
}

interface CardThemeLabel {
  readonly en: string
  readonly tc: string
}

const CHANCE_CARDS: readonly EventCardSpec[] = [
  {
    id: 'ch-go',
    deck: 'chance',
    en: 'Airport Express to GO (+$200)',
    tc: '搭機場快綫返起點 (+$200)',
    effect: { kind: 'move-to', tileId: 0, passGo: true },
  },
  {
    id: 'ch-peak',
    deck: 'chance',
    en: 'Peak Tram ride to The Peak',
    tc: '搭山頂纜車直上太平山',
    effect: { kind: 'move-to', tileId: 39, passGo: true },
  },
  {
    id: 'ch-t3hq',
    deck: 'chance',
    en: 'Sprint demo at T3 HQ',
    tc: '去 T3 總部做 Sprint Demo',
    effect: { kind: 'move-to', tileId: 37, passGo: true },
  },
  {
    id: 'ch-typhoon',
    deck: 'chance',
    en: 'Typhoon Signal #8 · Rent frozen 1 round',
    tc: '懸掛八號風球 · 全場免租 1 回合',
    effect: { kind: 'typhoon8', rounds: 1 },
  },
  {
    id: 'ch-rate',
    deck: 'chance',
    en: 'HIBOR rate hike · Build +25% for 2 rounds',
    tc: '拆息加息周期 · 起屋貴 25%（2 回合）',
    effect: { kind: 'rate-hike', rounds: 2 },
  },
  {
    id: 'ch-pr',
    deck: 'chance',
    en: 'PR approved first try (+$150)',
    tc: 'PR 一次過 Approved (+$150)',
    effect: { kind: 'collect', amount: 150 },
  },
  {
    id: 'ch-verify',
    deck: 'chance',
    en: 'Forgot verify:pr (-$75)',
    tc: '唔記得跑 verify:pr (-$75)',
    effect: { kind: 'pay', amount: 75 },
  },
  {
    id: 'ch-back3',
    deck: 'chance',
    en: 'Cross-harbour jam · Back 3 tiles',
    tc: '紅隧塞車 · 倒退 3 格',
    effect: { kind: 'move-delta', steps: -3 },
  },
  {
    id: 'ch-tea',
    deck: 'chance',
    en: 'Treat team to milk tea (-$40 each)',
    tc: '請全 Team 飲絲襪奶茶（每人 $40）',
    effect: { kind: 'pay-each', amount: 40 },
  },
  {
    id: 'ch-jail',
    deck: 'chance',
    en: 'Prod deploy crash · Go to Stanley Jail',
    tc: 'Prod 炒車 · 即刻入赤柱',
    effect: { kind: 'go-to-jail' },
  },
  {
    id: 'ch-bail',
    deck: 'chance',
    en: 'Rollback Pass · Leave Jail free',
    tc: '一鍵 Rollback 券 · 免保釋出獄',
    effect: { kind: 'jail-free' },
  },
  {
    id: 'ch-repairs',
    deck: 'chance',
    en: 'Building audit · $25/house, $100/hotel',
    tc: '屋宇署驗樓 · 每屋 $25 / 每酒店 $100',
    effect: { kind: 'repairs', perHouse: 25, perHotel: 100 },
  },
]

const CHEST_CARDS: readonly EventCardSpec[] = [
  {
    id: 'cs-voucher',
    deck: 'chest',
    en: 'HK Consumption Voucher (+$100)',
    tc: '政府派發消費券 (+$100)',
    effect: { kind: 'collect', amount: 100 },
  },
  {
    id: 'cs-hotfix',
    deck: 'chest',
    en: 'Zero-downtime hotfix bonus (+$200)',
    tc: '零停機 Hotfix 救火獎金 (+$200)',
    effect: { kind: 'collect', amount: 200 },
  },
  {
    id: 'cs-dividend',
    deck: 'chest',
    en: 'MTR dividend payout (+$80)',
    tc: '港鐵股息分紅 (+$80)',
    effect: { kind: 'collect', amount: 80 },
  },
  {
    id: 'cs-bday',
    deck: 'chest',
    en: 'Team launch party (+$40 each)',
    tc: '專案上線慶功（每人夾 $40）',
    effect: { kind: 'collect-each', amount: 40 },
  },
  {
    id: 'cs-taxrefund',
    deck: 'chest',
    en: 'Tax rebate (+$60)',
    tc: '政府退稅 (+$60)',
    effect: { kind: 'collect', amount: 60 },
  },
  {
    id: 'cs-cloud',
    deck: 'chest',
    en: 'T3 Cloud bill spike (-$100)',
    tc: 'T3 雲端帳單超支 (-$100)',
    effect: { kind: 'pay', amount: 100 },
  },
  {
    id: 'cs-park',
    deck: 'chest',
    en: 'Mong Kok parking ticket (-$50)',
    tc: '旺角違泊牛肉乾 (-$50)',
    effect: { kind: 'pay', amount: 50 },
  },
  {
    id: 'cs-typhoon',
    deck: 'chest',
    en: 'Typhoon Signal #8 · Rent frozen 1 round',
    tc: '懸掛八號風球 · 全場免租 1 回合',
    effect: { kind: 'typhoon8', rounds: 1 },
  },
  {
    id: 'cs-bail',
    deck: 'chest',
    en: 'Legal Aid Pass · Leave Jail free',
    tc: '律師信免罪卡 · 免費出赤柱',
    effect: { kind: 'jail-free' },
  },
  {
    id: 'cs-go',
    deck: 'chest',
    en: 'Star Ferry express to GO (+$200)',
    tc: '坐天星小輪直返起點 (+$200)',
    effect: { kind: 'move-to', tileId: 0, passGo: true },
  },
  {
    id: 'cs-jail',
    deck: 'chest',
    en: 'Pushed directly to main · Stanley Jail',
    tc: '直接 Push 上 main · 入赤柱反思',
    effect: { kind: 'go-to-jail' },
  },
  {
    id: 'cs-renovate',
    deck: 'chest',
    en: 'Tong Lau facelift · $40/house, $115/hotel',
    tc: '唐樓翻新工程 · 每屋 $40 / 每酒店 $115',
    effect: { kind: 'repairs', perHouse: 40, perHotel: 115 },
  },
]

const AVENGERS_CARD_LABELS: Readonly<Record<string, CardThemeLabel>> = {
  'ch-go': {
    en: 'Quinjet express back to S.H.I.E.L.D. GO (+$200)',
    tc: '昆式戰機直返神盾起點 (+$200)',
  },
  'ch-peak': {
    en: 'Bifrost beam straight to Stark Tower',
    tc: '彩虹橋直達史塔克大樓',
  },
  'ch-t3hq': {
    en: 'Avengers Assemble at Avengers HQ',
    tc: '復仇者集結！前往復仇者基地',
  },
  'ch-typhoon': {
    en: 'Time Stone Shield · Rent frozen 1 round',
    tc: '時間寶石護盾 · 全場免租 1 回合',
  },
  'ch-rate': {
    en: 'Stark Power Surge · Build +25% for 2 rounds',
    tc: '史塔克超載 · 起樓貴 25%（2 回合）',
  },
  'ch-pr': {
    en: 'Wakanda Vibranium grant (+$150)',
    tc: '瓦干達汎合金科研補助 (+$150)',
  },
  'ch-verify': {
    en: 'Hulk smashed the street (-$75)',
    tc: '浩克拆毀街道賠償 (-$75)',
  },
  'ch-back3': {
    en: 'Doctor Strange sling ring · Back 3 tiles',
    tc: '奇異博士傳送門 · 倒退 3 格',
  },
  'ch-tea': {
    en: 'Buy Shawarma for the squad (-$40 each)',
    tc: '請復仇者食烤肉（每人 $40）',
  },
  'ch-jail': {
    en: 'Ultron ambush · Locked in The Raft',
    tc: '奧創突襲 · 被困木筏監獄',
  },
  'ch-bail': {
    en: 'Nick Fury Clearance · Leave The Raft free',
    tc: '尼克福瑞特赦卡 · 免費離開監獄',
  },
  'ch-repairs': {
    en: 'Damage Control audit · $25/base, $100/tower',
    tc: '損害控制局維修 · 每基地 $25 / 每大樓 $100',
  },
  'cs-voucher': {
    en: 'S.H.I.E.L.D. Mission Stipend (+$100)',
    tc: '神盾局任務津貼 (+$100)',
  },
  'cs-hotfix': {
    en: 'J.A.R.V.I.S. armor bounty (+$200)',
    tc: '賈維斯裝甲升級獎金 (+$200)',
  },
  'cs-dividend': {
    en: 'Stark Industries dividend (+$80)',
    tc: '史塔克工業股息 (+$80)',
  },
  'cs-bday': {
    en: 'Victory banquet at Stark Tower (+$40 each)',
    tc: '復仇者慶功宴（每人夾 $40）',
  },
  'cs-taxrefund': {
    en: 'Pym Particle patent rebate (+$60)',
    tc: '皮姆粒子專利退稅 (+$60)',
  },
  'cs-cloud': {
    en: 'Helicarrier fuel surcharge (-$100)',
    tc: '空中母艦燃料費 (-$100)',
  },
  'cs-park': {
    en: 'Quinjet no-fly zone fine (-$50)',
    tc: '昆式戰機禁飛區罰款 (-$50)',
  },
  'cs-typhoon': {
    en: 'Vibranium Dome · Rent frozen 1 round',
    tc: '汎合金防禦罩 · 全場免租 1 回合',
  },
  'cs-bail': {
    en: 'Quantum Tunnel Pass · Escape The Raft free',
    tc: '量子隧道通行證 · 免費逃離監獄',
  },
  'cs-go': {
    en: 'Sling Ring portal to S.H.I.E.L.D. GO (+$200)',
    tc: '傳送門直返神盾起點 (+$200)',
  },
  'cs-jail': {
    en: 'Broke the Sokovia Accords · Go to The Raft',
    tc: '違反蘇科維亞協議 · 入木筏監獄',
  },
  'cs-renovate': {
    en: 'Stark Tower retrofit · $40/base, $115/tower',
    tc: '基地裝甲翻新 · 每基地 $40 / 每大樓 $115',
  },
}

const ALL_CARDS: readonly EventCardSpec[] = [...CHANCE_CARDS, ...CHEST_CARDS]

const cardById = (cardId: string): EventCardSpec | null =>
  ALL_CARDS.find((card) => card.id === cardId) ?? null

export { ALL_CARDS, AVENGERS_CARD_LABELS, CHANCE_CARDS, CHEST_CARDS, cardById }
export type { CardDeck, CardEffect, CardThemeLabel, EventCardSpec }
