const ERROR_TC: Record<string, string> = {
  'This plot does not need water right now.': '這塊田地暫時不需要澆水。',
  'There are no weeds on this plot.': '這塊田地沒有雜草。',
  'There are no pests on this plot.': '這塊田地沒有害蟲。',
  'Expand this locked plot first.': '請先解鎖這塊田地。',
  'Plow the withered stubble with the shovel first.': '先用鏟子清理枯萎作物。',
  'This plot already has a growing crop.': '這塊田地已經有作物。',
  'No mature crop on this plot.': '這塊田地沒有成熟的作物。',
  'This plot is already clear and ready to plant.': '這塊田地已經可以播種。',
  'Choose a growing crop to fertilize.': '請選擇成長中的作物施肥。',
  'This crop is already ripe and ready to harvest.': '作物已經成熟，可以收成。',
  'Normal Fertilizer can only be used once per season. Use Fast Fertilizer for more!':
    '普通肥料每季只可使用一次，可以改用高速肥料。',
  'Buy Normal Fertilizer in the Market first.': '請先到市集購買普通肥料。',
  'Buy Fast Fertilizer with T3 Vouchers in the Market first.': '請先到市集購買高速肥料。',
  'Buy Instant Fertilizer with T3 Vouchers in the Market first.': '請先到市集購買立即成熟肥料。',
  'Adopt a Guard Dog in the Market first.': '請先領養守衛犬。',
  'You already have a Guard Dog.': '你已經有守衛犬。',
  'You already own the Spotted Guard Dog.': '你已經有斑點犬。',
  'Your barn is empty. Harvest crops before selling.': '倉庫是空的，先收成作物吧。',
  'This plot is already unlocked.': '這塊田地已經解鎖。',
  'No further land expansions available.': '所有田地已經解鎖。',
  'Expand this plot before upgrading its soil.': '先解鎖田地再升級土壤。',
  'Clear this plot before upgrading its soil.': '先清理田地再升級土壤。',
  'This plot is already at maximum Gold Soil.': '這塊田地已經是最高級的金土地。',
  'Harvest your own crops instead of stealing.': '自己的作物可以直接收成。',
  'This crop is not ripe, already visited, or protected by owner reserve.':
    '作物未成熟、已經偷過，或受到保留收成保護。',
  'You already played a prank on this plot.': '你已經在這塊田地惡作劇過。',
  'Teammate farm not found.': '找不到隊友的農場。',
  'Choose a valid farm plot.': '請選擇有效的田地。',
  'Farm ready.': '農場準備好了。',
  'Opening QQ Farm...': '正在打開農場…',
  'Back on your home farm.': '已回到自己的農場。',
  'Visiting a teammate’s farm.': '正在探訪隊友的農場。',
}

interface CropMessageRule {
  matches(message: string, name: string): boolean
  format(name: string, level: number): string
}

interface FarmMessageRule {
  pattern: RegExp
  format(match: RegExpMatchArray): string
}

const CROP_MESSAGE_RULES: readonly CropMessageRule[] = [
  {
    matches: (message, name) => message === name + ' is still growing.',
    format: (name) => name + '仍在成長中。',
  },
  {
    matches: (message, name) => message.startsWith(name + ' unlocks'),
    format: (name, level) => name + '需要農場等級 ' + level + '。',
  },
  {
    matches: (message, name) => message.startsWith(name + ' requires'),
    format: (name) => name + '需要更高級的土壤。',
  },
  {
    matches: (message, name) => message.startsWith('Not enough ' + name),
    format: (name) => name + '種子或金幣不足。',
  },
  {
    matches: (message, name) => message.startsWith('No ' + name + ' in'),
    format: (name) => '倉庫沒有' + name + '。',
  },
]

const FARM_MESSAGE_RULES: readonly FarmMessageRule[] = [
  {
    pattern: /^Need (\d+) (coins|T3 Vouchers)/,
    format: (match) => '需要 ' + match[1] + (match[2] === 'coins' ? ' 金幣。' : ' 張 T3 禮券。'),
  },
  {
    pattern: /(?:requires Farm Lv\.|unlocks at Lv\.)(\d+)/,
    format: (match) => '需要農場等級 ' + match[1] + '，或使用 T3 禮券提早解鎖。',
  },
  { pattern: /^Expand plot #(\d+) first/, format: (match) => '請先解鎖田地 ' + match[1] + '。' },
  { pattern: /^Next T3 Voucher/, format: () => '繼續使用已連結的 T3，即可累積下一張禮券。' },
  { pattern: /^Daily T3 Voucher/, format: () => '今天的 T3 禮券已達上限。' },
  { pattern: /^Claimed \+\D*(\d*)/, format: (match) => '已獲得 ' + match[1] + ' 張 T3 禮券！' },
  { pattern: /^Buy Dog Food/, format: () => '狗糧不足，請到市集購買。' },
  { pattern: /prank|weeds|bugs/, format: () => '這塊田地目前不能再進行此惡作劇。' },
]

export { CROP_MESSAGE_RULES, ERROR_TC, FARM_MESSAGE_RULES }
