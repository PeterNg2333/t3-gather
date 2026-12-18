import { mountPhaser } from '@/engine/kit.ts'
import type { GameModule } from '@/kernel/sdk.ts'
import type { HkTycoonChannel } from './channel.types.ts'
import { HK_TYCOON_CANVAS } from './model/constants.ts'
import type { HkTycoonRuntime, hkTycoonSync } from './model/sync.dto.ts'
import { HkTycoonScene } from './scene/HkTycoonScene.ts'
import { tycoonCanvasLayout } from './scene/board-layout.helper.ts'
import { HkTycoonSession } from './session/tycoon-session.service.ts'

const hkTycoonModule: GameModule<HkTycoonChannel, typeof hkTycoonSync> = {
  mount: (container, runtime) => {
    let scene: HkTycoonScene | null = null
    const session = new HkTycoonSession(runtime)

    const mountScene = mountPhaser<HkTycoonRuntime>({
      label: 'HK Tycoon Monopoly board. Click the center dice to roll or click a tile to inspect.',
      background: '#0f1c22',
      fixedSize: HK_TYCOON_CANVAS,
      scenes: (ctx) => {
        const next = new HkTycoonScene(ctx, () => {
          if (scene === next) scene = null
        })
        scene = next
        return [next]
      },
    })

    const canvas = document.createElement('div')
    canvas.className = 'hk-tycoon-canvas'
    Object.assign(canvas.style, {
      position: 'absolute',
      width: `${HK_TYCOON_CANVAS.width}px`,
      height: `${HK_TYCOON_CANVAS.height}px`,
      transformOrigin: 'top left',
      aspectRatio: '16 / 9',
    })
    const previousBackground = container.style.background
    container.style.background = '#0f1c22'
    container.append(canvas)

    const resize = (): void => {
      const bounds = container.getBoundingClientRect()
      const layout = tycoonCanvasLayout(bounds.width, bounds.height)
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

export { hkTycoonModule }
export default hkTycoonModule
