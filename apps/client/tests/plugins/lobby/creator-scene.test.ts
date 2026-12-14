import { afterEach, describe, expect, test, vi } from 'vitest'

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
      Textures: { FilterMode: { NEAREST: 0, LINEAR: 1 } },
    },
  }
})

import { World } from '@/engine/world.ts'
import { entityPlacement, objectPlacement } from '@/engine/scenes/lobby-layout.helper.ts'
import { officeMap } from '@/plugins/lobby/office.map.ts'
import { creatorScenePlacement } from '@/plugins/lobby/animation-editor/creator-scene.helper.ts'
import { CreatorOfficeScene } from '@/plugins/lobby/animation-editor/creator-scene.mount.ts'
import {
  attachFakePhaserRuntime,
  createStubLoader,
  createTheme,
  fn,
} from '../../engine/lobby-scene.fixture.ts'

afterEach(() => vi.unstubAllGlobals())

describe('Creator Phaser scene placement', () => {
  test('uses a real office desk and puts the sprite on either side of its depth', () => {
    const world = new World(officeMap())
    const desk = world.objects.find((object) => object.asset === 'desk-pc')
    expect(desk).toBeDefined()
    if (!desk) return
    const behind = creatorScenePlacement(world, true)
    const front = creatorScenePlacement(world, false)
    const deskDepth = objectPlacement(desk, 32).depth
    expect(behind.targetAsset).toBe('desk-pc')
    expect(behind.camera).toEqual(front.camera)
    expect(entityPlacement(behind.actor, 32).depth).toBeLessThan(deskDepth)
    expect(entityPlacement(front.actor, 32).depth).toBeGreaterThan(deskDepth)
  })

  test('uses the spawn when the active world has no foreground object', () => {
    const world = new World({ rows: ['###', '#S#', '###'], portals: {} })
    expect(creatorScenePlacement(world, true)).toEqual({
      actor: world.spawn,
      camera: { x: 48, y: 48 },
      targetAsset: null,
    })
  })

  test('loads a draft crop in the real lobby scene and releases it on close', () => {
    const world = new World(officeMap())
    const theme = createTheme('default', '#101820')
    const source = {
      id: 'source-1',
      file: new File(['image'], 'draft.png'),
      originalFile: null,
      backgroundRemoved: false,
      grid: { columns: 2, rows: 1, marginX: 0, marginY: 0, gapX: 0, gapY: 0 },
      image: {
        name: 'draft.png',
        url: 'blob:draft',
        width: 128,
        height: 64,
        bytes: 5,
        mime: 'image/png' as const,
      },
    }
    const input = {
      frame: { sourceId: source.id, cellIndex: 0, durationMs: 125 },
      source,
      facing: 'down' as const,
      mirrored: false,
      pixelated: true,
      heightTiles: 1.5,
      body: null,
      behindObject: true,
    }
    const images: { onload: (() => void) | null; onerror: (() => void) | null; src: string }[] = []
    class FakeImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      src = ''
      constructor() {
        images.push(this)
      }
    }
    vi.stubGlobal('Image', FakeImage)
    const ready = vi.fn()
    const error = vi.fn()
    const scene = new CreatorOfficeScene(
      { world, theme, fallbackTheme: theme },
      input,
      ready,
      error,
      createStubLoader(),
    )
    const runtime = attachFakePhaserRuntime(scene)
    const addImage = vi.fn((key: string) => runtime.registerTexture(key))
    Object.assign(scene.textures, { addImage })
    const setEntities = vi.spyOn(scene, 'setEntities')

    scene.create()
    expect(ready).toHaveBeenCalledOnce()
    expect(images).toHaveLength(1)
    expect(setEntities).not.toHaveBeenCalled()
    expect(fn(runtime.camera, 'centerOn')).toHaveBeenCalled()
    images[0].onload?.()
    expect(addImage).toHaveBeenCalledOnce()
    const sprite = runtime.ofKind('sprite').at(-1)
    expect(sprite).toBeDefined()
    if (!sprite) return
    expect(fn(sprite, 'setDisplaySize')).toHaveBeenCalledWith(48, 48)
    scene.updateInput({ ...input, frame: { ...input.frame, cellIndex: 1 }, mirrored: true })
    expect(fn(sprite, 'setFlipX')).toHaveBeenLastCalledWith(true)
    expect(fn(runtime.textureOf('creator-source-source-1')!, 'add')).toHaveBeenCalledTimes(2)
    scene.updateInput({ ...input, body: { head: 48, foot: 16, widest: 16, tallest: 32 } })
    expect(fn(sprite, 'setDisplaySize')).toHaveBeenLastCalledWith(96, 96)
    expect(fn(sprite, 'setOrigin')).toHaveBeenLastCalledWith(0.5, 0.75)
    scene.disposePreview()
    expect(sprite.destroyed).toBe(true)
    expect(scene.textures.remove).toHaveBeenCalledWith('creator-source-source-1')
    runtime.triggerShutdown()
    expect(scene.textures.remove).toHaveBeenCalledTimes(1)
    expect(error).not.toHaveBeenCalled()
  })

  test('ignores image completion after the preview closes', () => {
    const world = new World({ rows: ['###', '#S#', '###'], portals: {} })
    const theme = createTheme('default', '#101820')
    const loaded: { callback: (() => void) | null } = { callback: null }
    class FakeImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(value: string) {
        if (value) loaded.callback = this.onload
      }
    }
    vi.stubGlobal('Image', FakeImage)
    const scene = new CreatorOfficeScene(
      { world, theme, fallbackTheme: theme },
      {
        frame: { sourceId: 'source-1', cellIndex: 0, durationMs: 125 },
        source: {
          id: 'source-1',
          file: new File(['image'], 'draft.png'),
          originalFile: null,
          backgroundRemoved: false,
          grid: { columns: 1, rows: 1, marginX: 0, marginY: 0, gapX: 0, gapY: 0 },
          image: {
            name: 'draft.png',
            url: 'blob:draft',
            width: 64,
            height: 64,
            bytes: 5,
            mime: 'image/png',
          },
        },
        facing: 'down',
        mirrored: false,
        pixelated: true,
        heightTiles: 1.5,
        body: null,
        behindObject: true,
      },
      vi.fn(),
      vi.fn(),
      createStubLoader(),
    )
    const runtime = attachFakePhaserRuntime(scene)
    const addImage = vi.fn()
    Object.assign(scene.textures, { addImage })
    scene.create()
    scene.disposePreview()
    loaded.callback?.()
    expect(addImage).not.toHaveBeenCalled()
    runtime.triggerShutdown()
  })
})
