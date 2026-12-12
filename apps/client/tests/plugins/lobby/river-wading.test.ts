import { describe, expect, test, vi } from 'vitest'

vi.mock('phaser', () => {
  class FakePhaserScene {
    constructor(config?: unknown) {
      void config
    }
  }
  return {
    default: {
      Scene: FakePhaserScene,
      Renderer: { Events: { RESTORE_WEBGL: 'restorewebgl' } },
    },
  }
})

import { LocalMotion } from '@/engine/interpolation.ts'
import { LobbyScene } from '@/engine/scenes/LobbyScene.ts'
import { World } from '@/engine/world.ts'
import { setup } from '@tests/plugins/lobby/lobby.fixture.ts'
import {
  attachFakePhaserRuntime,
  createEntity,
  createStubLoader,
  createTheme,
  fn,
} from '@tests/engine/lobby-scene.fixture.ts'

const creekLayout = {
  rows: ['########', '#S.~b..#', '#..~...#', '########'],
  floors: { '~': 'floor-river', b: 'floor-bridge' },
  portals: {},
  objects: [
    {
      id: 'warp-sign',
      asset: 'warp-signpost',
      x: 1,
      y: 2,
      w: 1,
      h: 1,
      solid: true,
      interaction: { kind: 'warp' as const, label: 'Warp east', to: { x: 6, y: 1 } },
    },
  ],
}

describe('walkable river wading, wet reactions, and quick-warp signposts', () => {
  test('LocalMotion slows wading steps in floor-river and stays full speed on dry bridges', () => {
    const world = new World(creekLayout)
    const dryMotion = new LocalMotion(world, { x: 1, y: 1 }, { stepMs: 150 })
    dryMotion.setDirection('right')
    dryMotion.update(150)
    expect(dryMotion.tile).toEqual({ x: 2, y: 1 })

    dryMotion.update(150)
    expect(dryMotion.tile).toEqual({ x: 2, y: 1 })
    expect(dryMotion.state.px).toBeCloseTo(2.75, 2)
    dryMotion.update(50)
    expect(dryMotion.tile).toEqual({ x: 3, y: 1 })

    const bridgeMotion = new LocalMotion(world, { x: 4, y: 1 }, { stepMs: 150 })
    bridgeMotion.setDirection('right')
    bridgeMotion.update(150)
    expect(bridgeMotion.tile).toEqual({ x: 5, y: 1 })
  })

  test('LobbyScene applies wet tint without hopping in river and extinguishes fire into steam', () => {
    const world = new World(creekLayout)
    const theme = createTheme('default', '#7ea84f')
    const scene = new LobbyScene({ world, theme, fallbackTheme: theme }, createStubLoader())
    const runtime = attachFakePhaserRuntime(scene)
    scene.create()

    scene.setEntities([createEntity('walker', 3, 1)])
    scene.update(100, 16)
    const sprite = runtime.ofKind('sprite').at(-1)!
    expect(fn(sprite, 'setTint')).toHaveBeenLastCalledWith(0x7fb4ff)
    expect(scene.tweens.add).not.toHaveBeenCalled()

    scene.setEntities([createEntity('walker', 4, 1)])
    scene.time.now = 2500
    scene.update(2500, 16)
    expect(fn(sprite, 'setTint')).toHaveBeenLastCalledWith(0x7fb4ff)

    scene.time.now = 3200
    scene.update(3200, 16)
    expect(fn(sprite, 'clearTint')).toHaveBeenCalled()

    scene.playReaction('walker', 'fire')
    scene.setEntities([createEntity('walker', 3, 1)])
    scene.time.now = 3400
    scene.update(3400, 16)
    expect(fn(sprite, 'setTint')).toHaveBeenLastCalledWith(0xe8f1f4)
  })

  test('LobbyService tracks wet state in river and teleports on quick-warp signpost arrival', () => {
    const { lobby, kernel, setNow } = setup(creekLayout)
    lobby.update(16, null)
    expect(lobby.get().wet).toBe(false)

    lobby.update(150, 'right')
    expect(lobby.get().wet).toBe(false)

    lobby.update(200, 'right')
    expect(lobby.get().wet).toBe(true)

    lobby.update(200, 'right')
    expect(lobby.get().wet).toBe(true)

    setNow(5000)
    lobby.update(16, null)
    expect(lobby.get().wet).toBe(false)

    const warpSetup = setup(creekLayout)
    warpSetup.lobby.click({ x: 1, y: 2 })
    warpSetup.lobby.update(16, null)
    expect(warpSetup.lobby.get().motion).toMatchObject({ px: 6, py: 1 })
    warpSetup.lobby.dispose()
    warpSetup.kernel.dispose()

    lobby.dispose()
    kernel.dispose()
  })
})
