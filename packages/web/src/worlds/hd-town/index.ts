import type { WorldExtension } from '@core/engine.ts'
import { hdTownManifest } from './manifest.ts'
import { hdTownRenderer } from './renderer.ts'

const hdTownWorld: WorldExtension = {
  id: hdTownManifest.id,
  manifest: hdTownManifest,
  renderer: hdTownRenderer,
}

export { hdTownManifest, hdTownRenderer, hdTownWorld }
