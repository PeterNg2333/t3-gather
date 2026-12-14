import { CLASSIC_TOOL_ART, type ClassicFarmTool } from '../scene/classic-tool-art.catalog.ts'

const FarmClassicToolIcon = ({ tool }: { tool: ClassicFarmTool }) => (
  <img className="farm-classic-icon" src={CLASSIC_TOOL_ART[tool]} alt="" aria-hidden="true" />
)

export { FarmClassicToolIcon }
export type { ClassicFarmTool }
