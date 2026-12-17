import type { EN } from './locale-en.catalog.ts'
import type { ActivityKind, FarmTool } from './types.ts'

type FarmLocaleTextKey = keyof typeof EN

const ACTIVITY_KEYS: Record<ActivityKind, FarmLocaleTextKey> = {
  visit: 'logVisit',
  animal: 'logAnimal',
  process: 'logProcess',
  fish: 'logFish',
  decoration: 'logDecoration',
  harvest: 'logHarvest',
  steal: 'logSteal',
  'dog-bite': 'logBite',
  'help-water': 'logWater',
  'help-weed': 'logWeed',
  'help-spray': 'logSpray',
  'sabotage-weed': 'logPrankWeed',
  'sabotage-pest': 'logPrankPest',
  expand: 'logExpand',
  'upgrade-soil': 'logUpgrade',
  'level-up': 'logLevel',
  't3-voucher': 'logVoucher',
  'bank-transfer': 'logBankTransfer',
  'bank-trade': 'logBankTrade',
}

const TOOL_KEYS: Record<FarmTool, FarmLocaleTextKey> = {
  smart: 'smart',
  plant: 'plant',
  harvest: 'harvest',
  shovel: 'plow',
  water: 'water',
  weed: 'weed',
  spray: 'spray',
  'fertilize-normal': 'normal',
  'fertilize-fast': 'fast',
  'fertilize-instant': 'instant',
  'upgrade-soil': 'upgrade',
  steal: 'steal',
  'sabotage-weed': 'prankWeed',
  'sabotage-pest': 'prankPest',
}

export { ACTIVITY_KEYS, TOOL_KEYS }
