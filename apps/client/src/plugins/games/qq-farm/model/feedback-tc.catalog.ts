import { OVERHAUL_TC } from './feedback-overhaul-tc.catalog.ts'
import type { FarmTextKey } from './locale.helper.ts'
import type { FarmAction } from './types.ts'

const SUCCESS_KEYS: Partial<Record<FarmAction['type'], FarmTextKey>> = {
  plant: 'planted',
  harvest: 'harvested',
  water: 'watered',
  weed: 'weeded',
  spray: 'sprayed',
  plow: 'cleared',
  fertilize: 'fertilized',
  'expand-plot': 'expanded',
  'upgrade-soil': 'upgraded',
  'buy-seed': 'bought',
  'buy-item': 'bought',
  'sell-crop': 'sold',
  'sell-all': 'sold',
  'adopt-dog': 'adopted',
  'switch-dog': 'switchedDog',
  'feed-dog': 'fed',
  steal: 'stolen',
  'sabotage-weed': 'pranked',
  'sabotage-pest': 'pranked',
}

const ERROR_TC: Record<string, string> = {
  ...OVERHAUL_TC,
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
  'Buy Fast Fertilizer in the Market first.': '請先到市集購買高速肥料。',
  'Buy Instant Fertilizer in the Market first.': '請先到市集購買立即成熟肥料。',
  'Adopt a Guard Dog in the Market first.': '請先領養守衛犬。',
  'You already have a Guard Dog.': '你已經有守衛犬。',
  'You already own the Spotted Guard Dog.': '你已經有斑點犬。',
  'Your barn is empty. Harvest crops before selling.': '倉庫是空的，先收成作物吧。',
  'This plot is already unlocked.': '這塊田地已經解鎖。',
  'No further land expansions available.': '所有田地已經解鎖。',
  'Expand this plot before upgrading its soil.': '先解鎖田地再升級土壤。',
  'Clear this plot before upgrading its soil.': '先清理田地再升級土壤。',
  'This plot is already at maximum Sapphire Soil.': '這塊田地已經是最高級的藍晶土地。',
  'Harvest your own crops instead of stealing.': '自己的作物可以直接收成。',
  'This crop is not ripe, already visited, or protected by owner reserve.':
    '作物未成熟、已經偷過，或受到保留收成保護。',
  'You already played a prank on this plot.': '你已經在這塊田地惡作劇過。',
  'Teammate farm not found.': '找不到隊友的農場。',
  'Choose a valid farm plot.': '請選擇有效的田地。',
  'Farm ready.': '農場準備好了。',
  'Opening Farm...': '正在打開農場…',
  'Back on your home farm.': '已回到自己的農場。',
  'Visiting a teammate’s farm.': '正在探訪隊友的農場。',
  'Welcome back!': '歡迎回來！',
  'Could not send invite.': '未能發送邀請。',
  'Storage is full. Sell some stock first.': '儲存空間已滿，請先出售一些庫存。',
  'You already have a cow.': '你已經有乳牛了。',
  'You already have a cat.': '你已經有貓咪了。',
  'Not enough coins to adopt this animal.': '金幣不足，暫時無法領養這隻動物。',
  'Adopt a cow first.': '請先領養乳牛。',
  'Your cow already has feed.': '乳牛已有足夠飼料。',
  'Not enough coins for feed.': '金幣不足，暫時無法購買飼料。',
  'Cow fed. Milk will be ready in 15 minutes.': '乳牛吃飽了，15 分鐘後可收集牛奶。',
  'No milk is ready yet.': '牛奶還未準備好。',
  '+1 fresh milk': '+1 份新鮮牛奶',
  'Adopt a cat first.': '請先領養貓咪。',
  'Your cat is still purring. Come back in a moment.': '貓咪正在呼嚕嚕，稍後再來吧。',
  '♥ Purr! Your cat loves the attention.': '♥ 呼嚕嚕！貓咪很喜歡你的陪伴。',
  'Your workshop is fully upgraded.': '加工坊已升至最高等級。',
  'Not enough coins for this workshop.': '金幣不足，暫時無法升級加工坊。',
  'Upgrade your workshop first.': '請先升級加工坊。',
  'Collect your current product first.': '請先領取目前的加工成品。',
  'Product storage is full.': '成品儲存空間已滿。',
  'Not enough milk.': '牛奶不足。',
  'Not enough crops in your barn.': '倉庫裡的作物不足。',
  'Your product is not ready yet.': '成品還未準備好。',
  'Nothing to sell.': '目前沒有可出售的物品。',
  'The pond needs a rest. Try again in a few minutes.': '池塘需要休息，請過幾分鐘再來。',
  'Your fishing collection is complete.': '釣魚收集已完成。',
  'Not enough coins for bait.': '金幣不足，暫時無法購買魚餌。',
  'No fish of this kind to sell.': '沒有這種魚可供出售。',
  'This decoration is already on your farm.': '農場已擺放這件裝飾。',
  'Not enough coins for this decoration.': '金幣不足，暫時無法購買這件裝飾。',
  'Invalid farm activity cursor.': '農場動態紀錄暫時未能更新。',
  'Choose a growing crop for the Mutation Catalyst.': '請選擇成長中的作物使用變異催化劑。',
  'This crop is already ripe to harvest.': '作物已經成熟，可以直接收成。',
  'This plot already has a Mutation Catalyst.': '這塊田地已經使用過變異催化劑。',
  'Buy a Mutation Catalyst from the Mystery Rat first.': '請先到神秘鼠松果商店兌換變異催化劑。',
  'Visit a teammate pasture to send a Giant Blessing.': '請探訪隊友的牧場再送上巨大祝福。',
  'This animal is already giant or blessed by you.': '這隻動物已經巨大化，或你已經祝福過牠。',
  'Daily Giant Blessing limit reached (10/day).': '今日巨大祝福次數已達上限（每日 10 次）。',
  'This animal is already giant.': '這隻動物已經是巨大變異了。',
  'Buy a Giant Pasture Charm from the Mystery Rat first.': '請先到神秘鼠松果商店兌換巨大化符咒。',
  'Mutation catalyst stock is full.': '變異催化劑庫存已滿。',
  'Giant charm stock is full.': '巨大化符咒庫存已滿。',
  'Applied Mutation Catalyst! Higher chance of rare crop mutation.':
    '已施加變異催化劑！收成時變異機率大幅提升。',
  'Choose a valid expedition zone.': '請選擇有效的遊歷地點。',
  'Choose a valid travel satchel.': '請選擇有效的旅行行囊。',
  'Unlock this pet companion before sending it on an expedition.':
    '請先解鎖這隻寵物夥伴再出發遊歷。',
  'Your pet is already out on an expedition.': '你的寵物已經在遊歷途中。',
  'No pet expedition is currently active.': '目前沒有進行中的寵物遊歷。',
  'Your pet is still traveling on its expedition.': '寵物還在遊歷中，請稍後再領取。',
  'Need 1 workshop product for the Workshop Crate.': '需要 1 份加工坊成品才可攜帶工坊補給箱。',
  'Pet expedition departed! Check back when it returns.': '寵物已出發遊歷，記得回來領取收穫！',
  'Choose a valid daily wish.': '請選擇有效的今日心願。',
  'You already claimed today’s Wishing Tree reward.': '你今天已經領取過許願樹獎勵了。',
  'Today’s wish is already hanging on the Wishing Tree.': '今日心願已經掛在許願樹上了。',
  'Hung your daily wish on the Wishing Tree!': '已將今日心願掛上許願樹！',
  'Visit a teammate’s farm to bless their Wishing Tree.': '請探訪隊友的農場再祝福許願樹。',
  'This teammate has no active wish today.': '這位隊友今天尚未掛上心願。',
  'This Wishing Tree already reached maximum blessings today.': '這棵許願樹今日祝福次數已滿。',
  'You already blessed this Wishing Tree today.': '你今天已經祝福過這棵許願樹了。',
  'Daily Wishing Tree blessing limit reached (10/day).':
    '今日許願樹祝福次數已達上限（每日 10 次）。',
  'Pick a daily wish on the Wishing Tree first.': '請先在許願樹選擇今日心願。',
  'Your wish is still ripening. Invite teammates to bless it!':
    '心願仍在熟成中，邀請隊友來祝福可加速！',
  'Choose a valid relic showcase pedestal.': '請選擇有效的珍藏展台位置。',
  'That showcase pedestal is already empty.': '這個珍藏展台本來就是空的。',
  'Collect this relic before placing it on a showcase pedestal.': '請先收集這件珍藏再上架展示。',
  'Removed relic from the showcase pedestal.': '已將珍藏從展台撤下。',
  'Updated Relic Gallery showcase pedestal!': '珍藏展台已更新！',
  'Your Apiary is already at maximum level.': '蜂巢已升至最高等級。',
  'Build the Apiary first.': '請先建造蜂巢。',
  'Bees are still gathering nectar.': '蜜蜂仍在採蜜中，請稍候。',
  'Apiary storage is full. Sell or use honey first.': '蜂巢儲存已滿，請先出售或使用蜂蜜。',
  'Collect Royal Jelly from your Apiary first.': '請先從蜂巢採收蜂王漿。',
  'Plant a growing crop before using Royal Jelly Tonic.':
    '請先種植成長中的作物再使用蜂王漿滋補液。',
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

const DOMAIN_LABEL_TC: Readonly<Record<string, string>> = {
  Farm: '農場',
  Pasture: '牧場',
  Workshop: '加工坊',
}

const domainLabelTc = (domain: string): string => DOMAIN_LABEL_TC[domain] ?? '加工坊'

const FARM_MESSAGE_RULES: readonly FarmMessageRule[] = [
  {
    pattern: /^A (cow|cat) joined your pasture!$/,
    format: (match) => `${match[1] === 'cow' ? '乳牛' : '貓咪'}加入了你的牧場！`,
  },
  {
    pattern: /^Workshop level (\d+) unlocked\.$/,
    format: (match) => `加工坊已解鎖第 ${match[1]} 級。`,
  },
  {
    pattern: /^Unlocks at (Farm|Pasture|Workshop) Lv\.(\d+)\.$/,
    format: (match) => `需要${domainLabelTc(match[1])}等級 ${match[2]}。`,
  },
  {
    pattern: /^Reached (Farm|Pasture|Workshop) Lv\.(\d+)!$/,
    format: (match) => `${domainLabelTc(match[1])}升至等級 ${match[2]}！`,
  },
  {
    pattern: /^Reached (Farm|Pasture|Workshop) Lv\.(\d+)! Earned \+(\d+) bonus coins\.$/,
    format: (match) =>
      `${domainLabelTc(match[1])}升至等級 ${match[2]}！獲得 ${match[3]} 金幣獎勵。`,
  },
  {
    pattern: /^Training complete: \+(\d+) (Farm|Pasture|Workshop) XP\.$/,
    format: (match) => `訓練完成！${domainLabelTc(match[2])}經驗 +${match[1]}。`,
  },
  {
    pattern: /^Sold (produce|fish) for (\d+) coins\.$/,
    format: (match) => `${match[1] === 'fish' ? '魚獲' : '產品'}已出售，獲得 ${match[2]} 金幣。`,
  },
  { pattern: /^Invited (.*)!$/, format: (match) => `已邀請 ${match[1]}！` },
  {
    pattern: /^Expedition returned with \+(\d+) coins and \+(\d+) pinecones!$/,
    format: (match) => `寵物遊歷歸來！獲得 ${match[1]} 金幣與 ${match[2]} 松果。`,
  },
  {
    pattern: /^Built Apiary to Lv\.(\d+)!$/,
    format: (match) => `已建造蜂巢（等級 ${match[1]}）！`,
  },
  {
    pattern: /^Upgraded Apiary to Lv\.(\d+)!$/,
    format: (match) => `蜂巢已升至等級 ${match[1]}！`,
  },
  {
    pattern: /^Collected \+(\d+) Honey(?: & \+(\d+) Royal Jelly)?!$/,
    format: (match) =>
      match[2]
        ? `採收了 ${match[1]} 份蜂蜜與 ${match[2]} 份蜂王漿！`
        : `採收了 ${match[1]} 份蜂蜜！`,
  },
  {
    pattern: /^Sold (\d+)× (Honey|Royal Jelly) for (\d+) coins\.$/,
    format: (match) =>
      `已出售 ${match[1]} 份${match[2] === 'Honey' ? '蜂蜜' : '蜂王漿'}，獲得 ${match[3]} 金幣。`,
  },
  {
    pattern: /^Royal Jelly Tonic boosted (\d+) growing plots \(-1h\) and \+(\d+) XP!$/,
    format: (match) => `蜂王漿滋補液加速了 ${match[1]} 塊田地（−1 小時），獲得 ${match[2]} 經驗！`,
  },
  {
    pattern: /^Apiary Lv\.(\d+) unlocks at Farm Lv\.(\d+)\.$/,
    format: (match) => `蜂巢等級 ${match[1]} 需要農場等級 ${match[2]}。`,
  },
  {
    pattern: /^Need (\d+) honey from your Apiary/,
    format: (match) => `需要蜂巢的 ${match[1]} 份蜂蜜。`,
  },
  {
    pattern: /^Need (\d+) harvested crops in your barn/,
    format: (match) => `倉庫需要至少 ${match[1]} 份已收成作物。`,
  },
  {
    pattern: /^Need (\d+) coins/,
    format: (match) => '需要 ' + match[1] + ' 金幣。',
  },
  {
    pattern: /(?:requires Farm Lv\.|unlocks at Lv\.)(\d+)/,
    format: (match) => '需要農場等級 ' + match[1] + '。',
  },
  { pattern: /^Expand plot #(\d+) first/, format: (match) => '請先解鎖田地 ' + match[1] + '。' },
  { pattern: /^Buy Dog Food/, format: () => '狗糧不足，請到市集購買。' },
  { pattern: /prank|weeds|bugs/, format: () => '這塊田地目前不能再進行此惡作劇。' },
]

export { CROP_MESSAGE_RULES, ERROR_TC, FARM_MESSAGE_RULES, SUCCESS_KEYS }
