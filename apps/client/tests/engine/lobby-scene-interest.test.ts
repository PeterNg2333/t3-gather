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
    },
  }
})

import { LobbyScene } from '@/engine/scenes/LobbyScene.ts'
import { DRAWN_TEXTURES } from '@/engine/scenes/lobby-art.helper.ts'
import { personalAssetKey } from '@/engine/scenes/personal-appearance-key.helper.ts'
import type { LobbyEntity } from '@/engine/types.ts'
import { World } from '@/engine/world.ts'
import { officeAppearance } from '@/plugins/skins/default/appearance.catalog.ts'
import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'

import {
  fn,
  createTheme,
  createStubLoader,
  attachFakePhaserRuntime,
  createEntity,
} from './lobby-scene.fixture.ts'

const TILE = 32
const NEAR_VIEW = { x: 0, y: 0, width: 4 * TILE, height: 3 * TILE }
const FAR_VIEW = { x: 40 * TILE, y: 0, width: 4 * TILE, height: 3 * TILE }

const createCorridor = () =>
  new World({ rows: ['#'.repeat(30), `#S${'.'.repeat(27)}#`, '#'.repeat(30)], portals: {} })

const walker = (id: string, px: number, facing: LobbyEntity['motion']['facing'], frame = 0) =>
  createEntity(id, px, 1, {
    spec: { presetId: 'walker' },
    motion: { px, py: 1, facing, moving: true, frame: frame as 0 | 1 | 2 },
  })

const createScene = (
  world = createCorridor(),
  onProjectileHit = vi.fn(),
  onEntityInterest = vi.fn(),
) => {
  const theme = createTheme('default', '#101820')
  const scene = new LobbyScene(
    { world, theme, fallbackTheme: theme, onProjectileHit, onEntityInterest },
    createStubLoader(),
  )
  const runtime = attachFakePhaserRuntime(scene)
  runtime.camera.worldView = { ...NEAR_VIEW }
  scene.create()
  return { scene, runtime, onProjectileHit }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('LobbyScene interest culling', () => {
  test('reports the same view hysteresis used for rendering and releases it on scene shutdown', () => {
    const interest = vi.fn()
    const { scene, runtime } = createScene(createCorridor(), vi.fn(), interest)
    const me = createEntity('me', 1, 1, { isSelf: true })
    scene.setEntities([me, walker('peer', 2, 'down')])
    expect(interest).toHaveBeenLastCalledWith({
      inView: new Set(['peer']),
      entered: ['peer'],
      left: [],
    })
    scene.setEntities([me, walker('peer', 6, 'down')])
    expect(interest).toHaveBeenCalledOnce()
    scene.setEntities([me, walker('peer', 8, 'down')])
    expect(interest).toHaveBeenLastCalledWith({
      inView: new Set(),
      entered: [],
      left: ['peer'],
    })
    scene.setEntities([me, walker('peer', 2, 'down')])
    runtime.triggerShutdown()
    expect(interest).toHaveBeenLastCalledWith({
      inView: new Set(),
      entered: [],
      left: ['peer'],
    })
  })
  test('hides a remote entity outside the view but still lets a projectile hit it', () => {
    const { scene, runtime, onProjectileHit } = createScene()
    scene.setEntities([
      createEntity('thrower', 1, 1, { isSelf: true }),
      createEntity('target', 8, 1, { bubble: 'far away' }),
    ])
    const [selfSprite, targetSprite] = runtime.ofKind('sprite')
    expect(fn(selfSprite, 'setVisible')).toHaveBeenLastCalledWith(true)
    expect(fn(targetSprite, 'setVisible')).toHaveBeenLastCalledWith(false)
    expect(targetSprite).toMatchObject({ x: 8.5 * TILE, y: 2 * TILE })

    scene.spawnProjectile({ ownerId: 'thrower', kind: 'snow', x: 1, y: 1, angleDeg: 0 })
    for (let frame = 0; frame < 60; frame += 1) scene.update(frame * 50, 50)

    expect(onProjectileHit).toHaveBeenCalledOnce()
    expect(onProjectileHit).toHaveBeenCalledWith(
      'target',
      'snow',
      { x: 1, y: 0 },
      expect.objectContaining({ kind: 'snow' }),
    )
    expect(fn(targetSprite, 'setVisible')).toHaveBeenLastCalledWith(false)
  })

  test('keeps the local player visible when the view does not contain it', () => {
    const { scene, runtime } = createScene()
    runtime.camera.worldView = { ...FAR_VIEW }
    scene.setEntities([createEntity('me', 1, 1, { isSelf: true })])
    scene.update(16, 16)
    const [selfSprite] = runtime.ofKind('sprite')
    expect(fn(selfSprite, 'setVisible')).toHaveBeenLastCalledWith(true)
    expect(fn(selfSprite, 'setVisible')).not.toHaveBeenCalledWith(false)
  })

  test('skips appearance work while culled and shows the latest position and facing on return', () => {
    const { scene, runtime } = createScene()
    const me = createEntity('me', 1, 1, { isSelf: true })
    scene.setEntities([me, walker('peer', 2, 'right', 2)])
    const peerSprite = runtime.ofKind('sprite')[1]
    expect(fn(peerSprite, 'setTexture')).toHaveBeenLastCalledWith('theme:1:walker', 8)

    runtime.camera.worldView = { ...FAR_VIEW }
    scene.update(16, 16)
    expect(fn(peerSprite, 'setVisible')).toHaveBeenLastCalledWith(false)
    expect(fn(peerSprite, 'setActive')).toHaveBeenLastCalledWith(false)
    const textureCalls = fn(peerSprite, 'setTexture').mock.calls.length
    const scaleCalls = fn(peerSprite, 'setScale').mock.calls.length

    for (let frame = 0; frame < 10; frame += 1) {
      scene.setEntities([me, walker('peer', 3 + frame, frame % 2 === 0 ? 'left' : 'up', 1)])
      scene.update(32 + frame * 16, 16)
    }
    expect(fn(peerSprite, 'setTexture')).toHaveBeenCalledTimes(textureCalls)
    expect(fn(peerSprite, 'setScale')).toHaveBeenCalledTimes(scaleCalls)
    expect(peerSprite).toMatchObject({ x: 12.5 * TILE, y: 2 * TILE })

    runtime.camera.worldView = { x: 9 * TILE, y: 0, width: 6 * TILE, height: 3 * TILE }
    scene.update(400, 16)
    expect(fn(peerSprite, 'setTexture')).toHaveBeenLastCalledWith('theme:1:walker', 10)
    expect(fn(peerSprite, 'setVisible')).toHaveBeenLastCalledWith(true)
    expect(fn(peerSprite, 'setActive')).toHaveBeenLastCalledWith(true)
    expect(peerSprite.x).toBeCloseTo(12.5 * TILE, 0)
  })

  test('does not reveal or hide an entity that hovers between the enter and leave margins', () => {
    const { scene, runtime } = createScene()
    const me = createEntity('me', 1, 1, { isSelf: true })
    scene.setEntities([me, createEntity('edge', 6, 1)])
    const edgeSprite = runtime.ofKind('sprite')[1]
    const hides = () =>
      fn(edgeSprite, 'setVisible').mock.calls.filter(([visible]) => visible === false).length
    expect(fn(edgeSprite, 'setVisible')).toHaveBeenLastCalledWith(true)
    for (let frame = 0; frame < 20; frame += 1) {
      scene.setEntities([me, createEntity('edge', frame % 2 === 0 ? 6 : 7, 1)])
      scene.update(frame * 16, 16)
    }
    expect(hides()).toBe(0)
    scene.setEntities([me, createEntity('edge', 8, 1)])
    expect(hides()).toBe(1)
    for (let frame = 0; frame < 20; frame += 1) {
      scene.setEntities([me, createEntity('edge', frame % 2 === 0 ? 7 : 8, 1)])
      scene.update(frame * 16, 16)
    }
    expect(fn(edgeSprite, 'setVisible')).toHaveBeenLastCalledWith(false)
    expect(hides()).toBe(1)
  })

  test('shows a three-tile teammate whose feet are below the view', () => {
    const { scene, runtime } = createScene()
    runtime.camera.worldView = { ...NEAR_VIEW, y: -3.9 * TILE }
    scene.setEntities([
      createEntity('me', 1, 1, { isSelf: true }),
      createEntity('tall', 2, 1, { heightTiles: 3 }),
    ])
    expect(fn(runtime.ofKind('sprite')[1], 'setVisible')).toHaveBeenLastCalledWith(true)
  })

  test('releases a personal appearance after it leaves and loads it again when it returns', async () => {
    const theme = createTheme('default', '#101820')
    const loader = createStubLoader()
    const ref = {
      source: 'personal' as const,
      ownerUid: 'owner',
      packageId: 'my-avatar',
      versionId: 'v1',
    }
    const manifest: AppearanceManifest = { ...officeAppearance, ...ref }
    const payload = vi.fn(async () => new Blob(['validated image'], { type: 'image/png' }))
    const reader = { manifest: vi.fn(async () => manifest), payload, useExtraFrames: () => false }
    const scene = new LobbyScene(
      {
        world: createCorridor(),
        theme,
        fallbackTheme: theme,
        getPersonalAppearance: () => reader,
      },
      loader,
    )
    const runtime = attachFakePhaserRuntime(scene)
    runtime.camera.worldView = { ...NEAR_VIEW }
    loader.loadManifestNow = vi.fn(async (...args: unknown[]) => {
      const key = Object.keys((args[1] as { assets: Record<string, unknown> }).assets)[0]
      runtime.registerTexture(`theme:1:${key}`)
    })
    scene.create()
    const me = createEntity('me', 1, 1, { isSelf: true })
    const friend = createEntity('friend', 2, 1, { appearanceRef: ref })
    scene.setEntities([me, friend])
    const friendSprite = runtime.ofKind('sprite')[1]
    const base = manifest.payloads.filter((item) => item.layer !== 'thumbnail')
    await vi.waitFor(() => expect(fn(friendSprite, 'setVisible')).toHaveBeenLastCalledWith(true))
    expect(payload).toHaveBeenCalledTimes(base.length)
    const downKey = `theme:1:${personalAssetKey(ref, 'avatar-down')}`
    expect(fn(friendSprite, 'setTexture')).toHaveBeenLastCalledWith(downKey, expect.any(String))

    runtime.camera.worldView = { ...FAR_VIEW }
    scene.update(16, 16)
    expect(fn(friendSprite, 'setTexture')).toHaveBeenLastCalledWith(DRAWN_TEXTURES.avatar)
    expect(fn(friendSprite, 'setVisible')).toHaveBeenLastCalledWith(false)

    const later = Date.now() + 16 * 60_000
    vi.spyOn(Date, 'now').mockReturnValue(later)
    scene.setEntities([me, friend])
    for (const item of base)
      expect(scene.textures.remove).toHaveBeenCalledWith(
        `theme:1:${personalAssetKey(ref, item.id)}`,
      )
    expect(reader.manifest).toHaveBeenCalledOnce()
    vi.mocked(Date.now).mockRestore()

    runtime.camera.worldView = { ...NEAR_VIEW }
    scene.setEntities([me, friend])
    await vi.waitFor(() => expect(payload).toHaveBeenCalledTimes(base.length * 2))
    await vi.waitFor(() => expect(fn(friendSprite, 'setVisible')).toHaveBeenLastCalledWith(true))
    expect(fn(friendSprite, 'setTexture')).toHaveBeenLastCalledWith(downKey, expect.any(String))
    runtime.triggerShutdown()
  })
})
