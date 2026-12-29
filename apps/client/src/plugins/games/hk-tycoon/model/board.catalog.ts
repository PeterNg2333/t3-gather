import type { PROPERTY_GROUP_IDS } from './constants.ts'

type PropertyGroupId = (typeof PROPERTY_GROUP_IDS)[number]

type TileKind =
  | 'go'
  | 'property'
  | 'railroad'
  | 'utility'
  | 'chance'
  | 'chest'
  | 'tax'
  | 'jail'
  | 'free-parking'
  | 'go-to-jail'

interface BoardTileSpec {
  readonly id: number
  readonly kind: TileKind
  readonly en: string
  readonly tc: string
  readonly group?: PropertyGroupId
  readonly price?: number
  readonly houseCost?: number
  readonly mortgage?: number
  readonly rents?: readonly [number, number, number, number, number, number]
  readonly taxAmount?: number
}

interface TileThemeLabel {
  readonly en: string
  readonly tc: string
}

const GROUP_COLORS: Readonly<Record<PropertyGroupId, string>> = {
  brown: '#8b572a',
  sky: '#56b4e9',
  pink: '#d93a96',
  orange: '#f48225',
  red: '#e4262c',
  yellow: '#eab308',
  green: '#1ba554',
  blue: '#0066b8',
}

const AVENGERS_GROUP_COLORS: Readonly<Record<PropertyGroupId, string>> = {
  brown: '#9a5b32',
  sky: '#22b8cf',
  pink: '#e64980',
  orange: '#fd7e14',
  red: '#e03131',
  yellow: '#fab005',
  green: '#2b8a3e',
  blue: '#1c7ed6',
}

const RAILROAD_RENTS = [25, 50, 100, 200] as const

const BOARD_TILES: readonly BoardTileSpec[] = [
  { id: 0, kind: 'go', en: 'GO', tc: '起點' },
  {
    id: 1,
    kind: 'property',
    en: 'Cheung Chau',
    tc: '長洲',
    group: 'brown',
    price: 60,
    houseCost: 50,
    mortgage: 30,
    rents: [2, 10, 30, 90, 160, 250],
  },
  { id: 2, kind: 'chest', en: 'T3 Chest', tc: 'T3 基金' },
  {
    id: 3,
    kind: 'property',
    en: 'Tin Shui Wai',
    tc: '天水圍',
    group: 'brown',
    price: 60,
    houseCost: 50,
    mortgage: 30,
    rents: [4, 20, 60, 180, 320, 450],
  },
  { id: 4, kind: 'tax', en: 'Stamp Duty', tc: '印花稅', taxAmount: 200 },
  { id: 5, kind: 'railroad', en: 'Airport Exp', tc: '機場快綫', price: 200, mortgage: 100 },
  {
    id: 6,
    kind: 'property',
    en: 'Sham Shui Po',
    tc: '深水埗',
    group: 'sky',
    price: 100,
    houseCost: 50,
    mortgage: 50,
    rents: [6, 30, 90, 270, 400, 550],
  },
  { id: 7, kind: 'chance', en: 'Chance', tc: '機會' },
  {
    id: 8,
    kind: 'property',
    en: 'Kwun Tong',
    tc: '觀塘',
    group: 'sky',
    price: 100,
    houseCost: 50,
    mortgage: 50,
    rents: [6, 30, 90, 270, 400, 550],
  },
  {
    id: 9,
    kind: 'property',
    en: 'Kowloon City',
    tc: '九龍城',
    group: 'sky',
    price: 120,
    houseCost: 50,
    mortgage: 60,
    rents: [8, 40, 100, 300, 450, 600],
  },
  { id: 10, kind: 'jail', en: 'Stanley Jail', tc: '赤柱' },
  {
    id: 11,
    kind: 'property',
    en: 'Mong Kok',
    tc: '旺角',
    group: 'pink',
    price: 140,
    houseCost: 100,
    mortgage: 70,
    rents: [10, 50, 150, 450, 625, 750],
  },
  { id: 12, kind: 'utility', en: 'T3 Cloud', tc: 'T3 雲端', price: 150, mortgage: 75 },
  {
    id: 13,
    kind: 'property',
    en: 'Yau Ma Tei',
    tc: '油麻地',
    group: 'pink',
    price: 140,
    houseCost: 100,
    mortgage: 70,
    rents: [10, 50, 150, 450, 625, 750],
  },
  {
    id: 14,
    kind: 'property',
    en: 'Jordan',
    tc: '佐敦',
    group: 'pink',
    price: 160,
    houseCost: 100,
    mortgage: 80,
    rents: [12, 60, 180, 500, 700, 900],
  },
  { id: 15, kind: 'railroad', en: 'Mong Kok Stn', tc: '旺角站', price: 200, mortgage: 100 },
  {
    id: 16,
    kind: 'property',
    en: 'Sha Tin',
    tc: '沙田',
    group: 'orange',
    price: 180,
    houseCost: 100,
    mortgage: 90,
    rents: [14, 70, 200, 550, 750, 950],
  },
  { id: 17, kind: 'chest', en: 'T3 Chest', tc: 'T3 基金' },
  {
    id: 18,
    kind: 'property',
    en: 'Tsuen Wan',
    tc: '荃灣',
    group: 'orange',
    price: 180,
    houseCost: 100,
    mortgage: 90,
    rents: [14, 70, 200, 550, 750, 950],
  },
  {
    id: 19,
    kind: 'property',
    en: 'Tseung Kwan O',
    tc: '將軍澳',
    group: 'orange',
    price: 200,
    houseCost: 100,
    mortgage: 100,
    rents: [16, 80, 220, 600, 800, 1000],
  },
  { id: 20, kind: 'free-parking', en: 'T3 Break', tc: 'T3 休息' },
  {
    id: 21,
    kind: 'property',
    en: 'Tai Koo',
    tc: '太古',
    group: 'red',
    price: 220,
    houseCost: 150,
    mortgage: 110,
    rents: [18, 90, 250, 700, 875, 1050],
  },
  { id: 22, kind: 'chance', en: 'Chance', tc: '機會' },
  {
    id: 23,
    kind: 'property',
    en: 'North Point',
    tc: '北角',
    group: 'red',
    price: 220,
    houseCost: 150,
    mortgage: 110,
    rents: [18, 90, 250, 700, 875, 1050],
  },
  {
    id: 24,
    kind: 'property',
    en: 'Aberdeen',
    tc: '香港仔',
    group: 'red',
    price: 240,
    houseCost: 150,
    mortgage: 120,
    rents: [20, 100, 300, 750, 925, 1100],
  },
  { id: 25, kind: 'railroad', en: 'Kowloon Stn', tc: '九龍站', price: 200, mortgage: 100 },
  {
    id: 26,
    kind: 'property',
    en: 'Tsim Sha Tsui',
    tc: '尖沙咀',
    group: 'yellow',
    price: 260,
    houseCost: 150,
    mortgage: 130,
    rents: [22, 110, 330, 800, 975, 1150],
  },
  {
    id: 27,
    kind: 'property',
    en: 'West Kowloon',
    tc: '西九龍',
    group: 'yellow',
    price: 260,
    houseCost: 150,
    mortgage: 130,
    rents: [22, 110, 330, 800, 975, 1150],
  },
  { id: 28, kind: 'utility', en: 'HK Power', tc: '港燈', price: 150, mortgage: 75 },
  {
    id: 29,
    kind: 'property',
    en: 'Hung Hom',
    tc: '紅磡',
    group: 'yellow',
    price: 280,
    houseCost: 150,
    mortgage: 140,
    rents: [24, 120, 360, 850, 1025, 1200],
  },
  { id: 30, kind: 'go-to-jail', en: 'Prod Crash', tc: '入赤柱' },
  {
    id: 31,
    kind: 'property',
    en: 'Causeway Bay',
    tc: '銅鑼灣',
    group: 'green',
    price: 300,
    houseCost: 200,
    mortgage: 150,
    rents: [26, 130, 390, 900, 1100, 1275],
  },
  {
    id: 32,
    kind: 'property',
    en: 'Wan Chai',
    tc: '灣仔',
    group: 'green',
    price: 300,
    houseCost: 200,
    mortgage: 150,
    rents: [26, 130, 390, 900, 1100, 1275],
  },
  { id: 33, kind: 'chest', en: 'T3 Chest', tc: 'T3 基金' },
  {
    id: 34,
    kind: 'property',
    en: 'Admiralty',
    tc: '金鐘',
    group: 'green',
    price: 320,
    houseCost: 200,
    mortgage: 160,
    rents: [28, 150, 450, 1000, 1200, 1400],
  },
  { id: 35, kind: 'railroad', en: 'Central Stn', tc: '中環站', price: 200, mortgage: 100 },
  { id: 36, kind: 'chance', en: 'Chance', tc: '機會' },
  {
    id: 37,
    kind: 'property',
    en: 'T3 HQ',
    tc: 'T3 總部',
    group: 'blue',
    price: 350,
    houseCost: 200,
    mortgage: 175,
    rents: [35, 175, 500, 1100, 1300, 1500],
  },
  { id: 38, kind: 'tax', en: 'Profits Tax', tc: '利得稅', taxAmount: 100 },
  {
    id: 39,
    kind: 'property',
    en: 'The Peak',
    tc: '太平山',
    group: 'blue',
    price: 400,
    houseCost: 200,
    mortgage: 200,
    rents: [50, 200, 600, 1400, 1700, 2000],
  },
]

const AVENGERS_TILE_LABELS: Readonly<Record<number, TileThemeLabel>> = {
  0: { en: 'S.H.I.E.L.D.', tc: '神盾起點' },
  1: { en: 'Queens', tc: '皇后區' },
  2: { en: 'S.H.I.E.L.D.', tc: '神盾補給' },
  3: { en: 'Brooklyn', tc: '布魯克林' },
  4: { en: 'Accords Tax', tc: '協議稅' },
  5: { en: 'Quinjet', tc: '昆式戰機' },
  6: { en: "Hell's Kit.", tc: '地獄廚房' },
  7: { en: 'Infinity', tc: '無限機會' },
  8: { en: 'Harlem', tc: '哈林區' },
  9: { en: 'Stark Expo', tc: '史塔克展' },
  10: { en: 'The Raft', tc: '木筏監獄' },
  11: { en: 'Sanctum', tc: '至聖所' },
  12: { en: 'Arc Reactor', tc: '方舟反應爐' },
  13: { en: 'Kamar-Taj', tc: '卡瑪泰姬' },
  14: { en: 'Pym Labs', tc: '皮姆實驗' },
  15: { en: 'Helicarrier', tc: '空中母艦' },
  16: { en: 'Sokovia', tc: '蘇科維亞' },
  17: { en: 'S.H.I.E.L.D.', tc: '神盾補給' },
  18: { en: 'Madripoor', tc: '馬德里坡' },
  19: { en: 'New Asgard', tc: '新阿斯嘉' },
  20: { en: 'Shawarma', tc: '烤肉獎池' },
  21: { en: 'Knowhere', tc: '無知之地' },
  22: { en: 'Infinity', tc: '無限機會' },
  23: { en: 'Xandar', tc: '柴達星' },
  24: { en: 'Sakaar', tc: '薩卡星' },
  25: { en: 'Bifrost', tc: '彩虹橋' },
  26: { en: 'Wakanda', tc: '瓦干達' },
  27: { en: "Shuri's Lab", tc: '舒莉實驗' },
  28: { en: 'Tesseract', tc: '宇宙魔方' },
  29: { en: 'Vibranium', tc: '汎合金礦' },
  30: { en: 'Ultron Trap', tc: '奧創突襲' },
  31: { en: 'Asgard', tc: '阿斯嘉' },
  32: { en: 'Vormir', tc: '佛米爾星' },
  33: { en: 'S.H.I.E.L.D.', tc: '神盾補給' },
  34: { en: 'Titan', tc: '泰坦星' },
  35: { en: 'Milano Dock', tc: '米蘭號' },
  36: { en: 'Infinity', tc: '無限機會' },
  37: { en: 'Avengers HQ', tc: '復仇者基地' },
  38: { en: 'Stark Tax', tc: '史塔克稅' },
  39: { en: 'Stark Tower', tc: '史塔克大樓' },
}

const GROUP_TILE_IDS: Readonly<Record<PropertyGroupId, readonly number[]>> = {
  brown: [1, 3],
  sky: [6, 8, 9],
  pink: [11, 13, 14],
  orange: [16, 18, 19],
  red: [21, 23, 24],
  yellow: [26, 27, 29],
  green: [31, 32, 34],
  blue: [37, 39],
}

const RAILROAD_TILE_IDS = [5, 15, 25, 35] as const
const UTILITY_TILE_IDS = [12, 28] as const

const tileById = (tileId: number): BoardTileSpec => {
  const tile = BOARD_TILES[tileId]
  if (!tile) throw new Error(`Invalid board tile id: ${tileId}`)
  return tile
}

const isOwnableTile = (tile: BoardTileSpec): boolean =>
  tile.kind === 'property' || tile.kind === 'railroad' || tile.kind === 'utility'

export {
  AVENGERS_GROUP_COLORS,
  AVENGERS_TILE_LABELS,
  BOARD_TILES,
  GROUP_COLORS,
  GROUP_TILE_IDS,
  RAILROAD_RENTS,
  RAILROAD_TILE_IDS,
  UTILITY_TILE_IDS,
  isOwnableTile,
  tileById,
}
export type { BoardTileSpec, PropertyGroupId, TileKind, TileThemeLabel }
