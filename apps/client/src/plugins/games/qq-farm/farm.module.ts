import { mountPhaser } from '@/engine/kit.ts'
import type { GameModule } from '@/kernel/sdk.ts'
import type { FarmRuntime, farmSync } from './farm.sync.ts'
import { FarmScene } from '@/plugins/games/qq-farm/scene/FarmScene.ts'
import { FarmSession } from './scene/farm-session.service.ts'
import { FARM_ASSET_URLS } from './assets.manifest.ts'
import type { FarmChannel } from '@/plugins/games/qq-farm/channel.types.ts'
import {
  FARM_CANVAS,
  farmCanvasLayout,
} from '@/plugins/games/qq-farm/scene/canvas-layout.helper.ts'

const farmModule: GameModule<FarmChannel, typeof farmSync> = {
  mount: (container, runtime) => {
    let displayScale = 1
    let scene: FarmScene | null = null
    const canvas = document.createElement('div')
    const session = new FarmSession(
      runtime,
      () => scene?.render(),
      (action, result) => scene?.showFeedback(action, result),
    )
    const mountScene = mountPhaser<FarmRuntime>({
      label: 'Farm game. Arrow keys move between plots, Enter interacts with the selected plot.',
      background: '#7ab855',
      fps: 30,
      fixedSize: FARM_CANVAS,
      scenes: (runtime) => {
        canvas.style.visibility = 'hidden'
        const next = new FarmScene(
          runtime,
          session,
          () => {
            if (scene === next) scene = null
          },
          () => {
            if (scene !== next) return
            canvas.style.removeProperty('visibility')
            session.markFieldReady()
          },
          () => displayScale,
        )
        scene = next
        return [next]
      },
    })
    canvas.className = 'farm-scene-canvas'
    Object.assign(canvas.style, {
      position: 'absolute',
      width: `${FARM_CANVAS.width}px`,
      height: `${FARM_CANVAS.height}px`,
      transformOrigin: 'top left',
      aspectRatio: '16 / 9',
    })
    const background = container.style.background
    container.style.background = `#b2d990 url("${FARM_ASSET_URLS['meadow-wide']}") center / contain no-repeat`
    container.append(canvas)
    const resize = () => {
      const bounds = container.getBoundingClientRect()
      const layout = farmCanvasLayout(bounds.width, bounds.height)
      displayScale = layout.scale
      Object.assign(canvas.style, {
        left: `${layout.left}px`,
        top: `${layout.top}px`,
        transform: `scale(${layout.scale})`,
      })
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(container)
    const unmount = mountScene(canvas, runtime)
    session.start()
    return () => {
      observer.disconnect()
      unmount()
      scene = null
      session.dispose()
      canvas.remove()
      container.style.background = background
    }
  },
}

export { farmModule }
export default farmModule
