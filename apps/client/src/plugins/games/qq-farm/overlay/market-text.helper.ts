import type { FarmLocale } from '../model/locale.helper.ts'

const MARKET_TEXT = {
  confirmBuy: ['Confirm purchase', '確認購買'],
  confirmSell: ['Confirm sale', '確認出售'],
  cancel: ['Cancel', '取消'],
  currency: ['Payment currency', '付款貨幣'],
  quantity: ['Quantity', '數量'],
  total: ['Total', '總額'],
  balance: ['Balance', '餘額'],
  after: ['Balance after purchase', '購買後餘額'],
  details: ['Item details', '物品資料'],
  catalogHint: [
    'Point at or focus an item for details. Select it to confirm a purchase.',
    '移到物品上或用鍵盤選取可查看資料，點選後確認購買。',
  ],
  chooseSeed: ['Choose a seed, then click empty plots to plant.', '選好種子後，點空地即可播種。'],
  seedHeld: ['Seed in hand', '手持種子'],
  noStock: ['No seeds left. Open the backpack to restock.', '種子已用完，請開啟背包補充。'],
  stockFull: ['Storage is full.', '倉庫已滿。'],
  invalidQuantity: ['Choose a valid quantity.', '請選擇有效數量。'],
  buyAndPlant: ['Buy and plant', '購買並播種'],
  sellHint: [
    'Select a harvest to confirm its sale. Ingredients sold here cannot be used in recipes or training.',
    '點選收成後確認出售；售出後不能再用於加工或訓練。',
  ],
  ready: ['Ready to harvest', '可以收穫'],
} as const

const marketText = (locale: FarmLocale, key: keyof typeof MARKET_TEXT): string =>
  MARKET_TEXT[key][locale === 'tc' ? 1 : 0]

export { marketText }
