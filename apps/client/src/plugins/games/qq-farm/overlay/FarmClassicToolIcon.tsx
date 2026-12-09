import shovelUrl from '../assets/classic-tool-shovel.webp?url'
import backpackUrl from '../assets/classic-tool-backpack.webp?url'
import waterUrl from '../assets/classic-tool-water.webp?url'
import sprayUrl from '../assets/classic-tool-spray.webp?url'
import weedUrl from '../assets/classic-tool-weed.webp?url'
import harvestUrl from '../assets/classic-tool-harvest.webp?url'
import harvestAllUrl from '../assets/classic-tool-harvest-all.webp?url'
import warehouseUrl from '../assets/classic-tool-warehouse.webp?url'
import toolboxUrl from '../assets/classic-tool-toolbox.webp?url'

type ClassicFarmTool =
  | 'shovel'
  | 'backpack'
  | 'water'
  | 'spray'
  | 'weed'
  | 'harvest'
  | 'harvest-all'
  | 'warehouse'
  | 'toolbox'

const CLASSIC_TOOL_ART: Readonly<Record<ClassicFarmTool, string>> = {
  shovel: shovelUrl,
  backpack: backpackUrl,
  water: waterUrl,
  spray: sprayUrl,
  weed: weedUrl,
  harvest: harvestUrl,
  'harvest-all': harvestAllUrl,
  warehouse: warehouseUrl,
  toolbox: toolboxUrl,
}

const FarmClassicToolIcon = ({ tool }: { tool: ClassicFarmTool }) => (
  <img className="farm-classic-icon" src={CLASSIC_TOOL_ART[tool]} alt="" aria-hidden="true" />
)

export { FarmClassicToolIcon }
export type { ClassicFarmTool }
