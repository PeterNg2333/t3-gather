import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import type { FarmTool } from '../model/types.ts'
import { CLASSIC_TOOL_ART } from '../scene/classic-tool-art.catalog.ts'

const TOOL_CURSORS: Record<Exclude<FarmTool, 'smart'>, string> = {
  plant: CLASSIC_TOOL_ART.backpack,
  harvest: CLASSIC_TOOL_ART.harvest,
  steal: CLASSIC_TOOL_ART.harvest,
  shovel: CLASSIC_TOOL_ART.shovel,
  water: CLASSIC_TOOL_ART.water,
  spray: CLASSIC_TOOL_ART.spray,
  weed: CLASSIC_TOOL_ART.weed,
  'fertilize-normal': FARM_ASSET_URLS['icon-fertilizer'],
  'fertilize-fast': FARM_ASSET_URLS['icon-fertilizer-fast'],
  'fertilize-instant': FARM_ASSET_URLS['icon-fertilizer-instant'],
  'upgrade-soil': FARM_ASSET_URLS['icon-upgrade'],
  'sabotage-weed': FARM_ASSET_URLS['state-weeds'],
  'sabotage-pest': FARM_ASSET_URLS['state-pests'],
}
const cursorArt = (tool: FarmTool) => (tool === 'smart' ? null : TOOL_CURSORS[tool])
const cursors = new Map<string, Promise<string>>()

const loadToolCursor = (url: string): Promise<string> => {
  const cached = cursors.get(url)
  if (cached) return cached
  const image = new Image()
  image.src = url
  const cursor = image
    .decode()
    .then(() => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 44
      const pen = canvas.getContext('2d')
      if (!pen) return 'pointer'
      const scale = 42 / Math.max(image.naturalWidth, image.naturalHeight)
      const width = image.naturalWidth * scale
      const height = image.naturalHeight * scale
      pen.drawImage(image, (44 - width) / 2, (44 - height) / 2, width, height)
      return `url("${canvas.toDataURL()}") 22 22, pointer`
    })
    .catch(() => {
      cursors.delete(url)
      return 'pointer'
    })
  cursors.set(url, cursor)
  return cursor
}

export { cursorArt, loadToolCursor }
