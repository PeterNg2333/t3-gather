import { describe, expect, test, vi } from 'vitest'
import type Phaser from 'phaser'

vi.mock('phaser', () => ({
  default: { Scene: class {}, Renderer: { Events: { RESTORE_WEBGL: 'restorewebgl' } } },
}))

import { LobbyAmbientLayer } from '@/engine/scenes/lobby-ambient.layer.ts'
import { LobbyScene } from '@/engine/scenes/LobbyScene.ts'
import { World } from '@/engine/world.ts'
import { officeMap } from '@/plugins/lobby/office.map.ts'
import {
  attachFakePhaserRuntime,
  createEntity,
  createStubLoader,
  createTheme,
  fn,
  type FakeObject,
} from './lobby-scene.fixture.ts'

describe('LobbyAmbientLayer', () => {
  test('populates swaying meadow tufts, landmark glows, and pooled rustle motes, then cleans up cleanly', () => {
    const world = new World(officeMap())
    const theme = createTheme('default', '#9dc267')
    const scene = new LobbyScene({ world, theme, fallbackTheme: theme }, createStubLoader())
    const runtime = attachFakePhaserRuntime(scene)
    const layer = new LobbyAmbientLayer(scene, world, 32)
    const mockCanopy = scene.add.sprite(100, 100, 'treehouse')

    layer.render([mockCanopy as unknown as Phaser.GameObjects.Sprite])
    const createdImages = runtime.ofKind('image')
    expect(createdImages.length).toBeGreaterThan(26)

    const walker = createEntity('u1', 5, 25, {
      motion: { px: 5, py: 25, facing: 'right', moving: true, frame: 1 },
    })
    layer.update(16, [walker])
    walker.motion.px = 6
    layer.update(16, [walker])
    layer.update(600, [walker])

    expect(fn(mockCanopy as unknown as FakeObject, 'setRenderNodeRole')).toHaveBeenCalledWith(
      'BatchHandler',
      'BatchHandlerQuadSingle',
    )
    expect(fn(mockCanopy as unknown as FakeObject, 'setRotation')).toHaveBeenCalled()
    expect(runtime.ofKind('image')).toHaveLength(createdImages.length)

    layer.destroy()
    expect(createdImages.every((item) => item.destroyed)).toBe(true)
  })
})
