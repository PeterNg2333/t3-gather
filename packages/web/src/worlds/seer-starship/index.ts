import type { WorldExtension } from '@core/engine.ts'
import { seerStarshipManifest } from './manifest.ts'
import { seerRenderer } from './renderer.ts'

const seerStarshipWorld: WorldExtension = {
  id: seerStarshipManifest.id,
  manifest: seerStarshipManifest,
  renderer: seerRenderer,
}

export { seerRenderer, seerStarshipManifest, seerStarshipWorld }
