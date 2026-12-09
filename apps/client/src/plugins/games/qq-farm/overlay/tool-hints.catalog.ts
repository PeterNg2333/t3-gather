import type { FarmAssetKey } from '../assets.manifest.ts'
import type { FarmTextKey } from '../model/locale.helper.ts'

const TOOL_HINTS: Partial<Record<FarmAssetKey, FarmTextKey>> = {
  'tool-home': 'hintHome',
  'tool-harvest': 'hintSmart',
  'tool-harvest-all': 'hintHarvestAll',
  'tool-care-all': 'hintCareAll',
  'tool-plow-all': 'hintPlowAll',
  'tool-water': 'hintWater',
  'tool-shovel': 'hintClear',
  'icon-weed': 'hintWeed',
  'icon-spray': 'hintSpray',
  'tool-seeds': 'hintSeeds',
  'icon-fertilizer': 'hintTools',
  'icon-fodder': 'hintFeed',
  'tool-swatter': 'hintSwat',
  'tool-broom': 'hintSweep',
  basket: 'hintStock',
  'tool-shop': 'hintShop',
  'icon-upgrade': 'hintUpgrade',
  'icon-orders': 'hintOrders',
}

export { TOOL_HINTS }
