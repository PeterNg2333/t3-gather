import { beforeEach, expect, test, vi } from 'vitest'
import type Phaser from 'phaser'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { LobbyEntity } from '@/engine/types.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'

const harness = vi.hoisted(() => ({
  load: vi.fn<() => Promise<void>>(),
  unload: vi.fn(),
  animate: vi.fn(),
  sync: vi.fn(),
  layout: vi.fn(),
  theme: vi.fn(),
  destroy: vi.fn(),
  clear: vi.fn(),
}))

vi.mock('@/engine/asset-loader.ts', () => ({
  AssetLoader: class {
    loadManifestNow = harness.load
    unloadNamespace = harness.unload
    createAnimations = harness.animate
  },
}))
vi.mock('@/engine/avatar.ts', () => ({ AvatarService: class {} }))
vi.mock('@/engine/scenes/lobby-entity.layer.ts', () => ({
  LobbyEntityLayer: class {
    sync = harness.sync
    layout = harness.layout
    setTheme = harness.theme
    destroy = harness.destroy
  },
}))
vi.mock('@/engine/scenes/lobby-reaction.layer.ts', () => ({
  LobbyReactionLayer: class {
    clear = harness.clear
  },
}))
vi.mock('@/shared/lobby/theme.resolver.ts', () => ({
  ThemeResolver: class {
    resolve(theme: LobbyTheme): { theme: LobbyTheme } {
      return { theme }
    }
  },
}))

import { ResidentAvatars } from '@/plugins/lobby/resident-avatars.layer.ts'

const setup = () => {
  const theme: LobbyTheme = {
    tileSize: 32,
    floor: { asset: 'floor' },
    wall: { asset: 'floor' },
    portal: { asset: 'floor' },
    avatars: { default: { asset: 'avatar' } },
    manifest: {
      assets: {
        floor: { kind: 'image', url: '/floor.png' },
        avatar: { kind: 'image', url: '/avatar.png' },
      },
    },
  }
  const state = {
    skinId: 'default',
    skins: { default: { lobby: theme }, alternate: { lobby: { ...theme, zoom: 2 } } },
  }
  const toast = vi.fn()
  const ctx = {
    host: { getState: () => state, toast },
    session: { get: () => null },
  } as unknown as KernelContext
  const scene = {} as Phaser.Scene
  return { scene, state, toast, layer: new ResidentAvatars(scene, 32, ctx) }
}

const residents: LobbyEntity[] = [
  {
    id: 'resident-npc:test',
    spec: { presetId: 'default' },
    motion: { px: 28, py: 17, facing: 'right', moving: true, frame: 1 },
  },
]

beforeEach(() => {
  vi.clearAllMocks()
  harness.load.mockResolvedValue()
})

test('NPCs render in their own layer and load avatar artwork once per skin', async () => {
  const { scene, layer } = setup()
  layer.sync(residents)
  await Promise.resolve()
  expect(harness.load).toHaveBeenCalledWith(
    scene,
    { assets: { avatar: { kind: 'image', url: '/avatar.png' } }, animations: {} },
    { namespace: 'resident-avatars:1' },
  )
  expect(harness.sync).toHaveBeenLastCalledWith(residents, 'resident-avatars:1')
  layer.sync(residents)
  expect(harness.load).toHaveBeenCalledTimes(1)
  expect(harness.layout).toHaveBeenLastCalledWith('resident-avatars:1')
  layer.destroy()
  expect(harness.destroy).toHaveBeenCalledOnce()
  expect(harness.clear).toHaveBeenCalledOnce()
  expect(harness.unload).toHaveBeenLastCalledWith(scene, 'resident-avatars:1')
})

test('a slower previous skin cannot replace the current NPC artwork', async () => {
  let finish!: () => void
  harness.load.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve
    }),
  )
  const { scene, layer, state } = setup()
  layer.sync(residents)
  state.skinId = 'alternate'
  layer.sync(residents)
  await Promise.resolve()
  finish()
  await Promise.resolve()
  expect(harness.theme).toHaveBeenCalledTimes(1)
  expect(harness.theme.mock.calls[0][2]).toBe(2)
  expect(harness.sync).toHaveBeenLastCalledWith(residents, 'resident-avatars:2')
  expect(harness.unload).toHaveBeenCalledWith(scene, 'resident-avatars:1')
  layer.destroy()
})

test('unmount releases artwork even when its load completes after disposal', async () => {
  let finish!: () => void
  harness.load.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve
    }),
  )
  const { scene, layer, toast } = setup()
  layer.sync(residents)
  layer.destroy()
  harness.unload.mockClear()
  finish()
  await Promise.resolve()
  expect(harness.unload).toHaveBeenCalledWith(scene, 'resident-avatars:1')
  expect(harness.animate).not.toHaveBeenCalled()
  expect(harness.theme).not.toHaveBeenCalled()
  expect(toast).not.toHaveBeenCalled()
})
