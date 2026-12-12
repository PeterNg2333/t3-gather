import { CAMPUS_SURFACES } from '@/shared/lobby/campus.catalog.ts'
import type { LobbyFloorChunk } from '@/shared/lobby/theme.dto.ts'

const terraces: LobbyFloorChunk[] = []
for (const { material, x, y, w, h } of CAMPUS_SURFACES) {
  const wooden = material === 'deck'
  const columns = wooden ? Math.ceil(w / 3) : 1
  const rows = Math.ceil(h / 3)
  const width = w / columns
  const height = h / rows
  for (let column = 0; column < columns; column += 1) {
    for (let row = 0; row < rows; row += 1) {
      terraces.push({
        asset: { asset: wooden ? 'floor-hall-hd' : 'chunk-road-v' },
        x: x + column * width,
        y: y + row * height,
        w: width,
        h: height,
      })
    }
  }
}
export { terraces }
