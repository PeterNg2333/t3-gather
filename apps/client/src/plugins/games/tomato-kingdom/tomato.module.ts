import { mountPhaser } from '@/engine/kit.ts'
import type { GameModule, GameRuntimeContext } from '@/kernel/sdk.ts'
import tomatoSceneUrl from '@/plugins/games/tomato-kingdom/assets/tomato-kingdom-scene.webp?url'
import type { TomatoChannel } from './channel.types.ts'
import { TOMATO_CANVAS, tomatoCanvasLayout } from './constants.ts'
import { TomatoScene } from '@/plugins/games/tomato-kingdom/scene/TomatoScene.ts'
import { TomatoSession } from './tomato-session.service.ts'

const tomatoModule: GameModule<TomatoChannel> = {
  mount: (container, runtime) => {
    let scene: TomatoScene | null = null
    const session = new TomatoSession(runtime)

    const mountScene = mountPhaser<GameRuntimeContext<TomatoChannel>>({
      label: 'Tomato Kingdom fairy-tale focus grove. Click an empty stump desk to sit.',
      background: '#2c3a23',
      fixedSize: TOMATO_CANVAS,
      scenes: (ctx) => {
        const next = new TomatoScene(ctx, () => {
          if (scene === next) scene = null
        })
        scene = next
        return [next]
      },
    })

    const canvas = document.createElement('div')
    canvas.className = 'tomato-scene-canvas'
    Object.assign(canvas.style, {
      position: 'absolute',
      width: `${TOMATO_CANVAS.width}px`,
      height: `${TOMATO_CANVAS.height}px`,
      transformOrigin: 'top left',
      aspectRatio: '16 / 9',
    })
    const previousBackground = container.style.background
    container.style.background = `linear-gradient(rgba(30, 40, 24, 0.55), rgba(30, 40, 24, 0.55)), url("${tomatoSceneUrl}") center / cover no-repeat`
    container.append(canvas)

    const resize = (): void => {
      const bounds = container.getBoundingClientRect()
      const layout = tomatoCanvasLayout(bounds.width, bounds.height)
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
      container.style.background = previousBackground
    }
  },
}

export { tomatoModule }
export default tomatoModule
