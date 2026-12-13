import { beforeEach, expect, test, vi } from 'vitest'
import type { LobbyEntity, LobbySceneConfig } from '@/engine/types.ts'
import type { KernelContext } from '@/kernel/sdk.ts'

const harness = vi.hoisted(() => ({
  config: null as LobbySceneConfig | null,
  setEntities: vi.fn(),
  updateResidents: vi.fn(),
  talkAt: vi.fn(() => false),
}))

vi.mock('@/engine/scenes/LobbyScene.ts', () => ({
  LobbyScene: class {
    constructor(config: LobbySceneConfig) {
      harness.config = config
    }
    create(): void {}
    setEntities = harness.setEntities
  },
}))
vi.mock('@/engine/host.ts', () => ({
  PhaserHost: class {
    readonly ready = Promise.resolve()
    constructor(_container: unknown, options: { scenes: { create(): void }[] }) {
      options.scenes[0].create()
    }
    pause(): void {}
    resume(): void {}
    destroy(): void {}
  },
}))
vi.mock('@/engine/input.ts', () => ({
  DirectionInput: class {
    onPress(): void {}
    direction(): null {
      return null
    }
    destroy(): void {}
  },
}))
vi.mock('@/plugins/lobby/campus.helper.ts', () => ({ drawCampusPaths: vi.fn() }))
vi.mock('@/plugins/lobby/resident-npcs.layer.ts', () => ({
  ResidentNpcs: class {
    static playerInterest = (change: unknown) => change
    update = harness.updateResidents
    talkAt = harness.talkAt
    talkNearby(): boolean {
      return false
    }
    positions(): string {
      return '[]'
    }
    destroy(): void {}
  },
}))

import { mountLobby } from '@/plugins/lobby/lobby.mount.ts'
import { advanceProjectile, launchProjectile } from '@/engine/projectile.helper.ts'
import { setup } from './lobby.fixture.ts'

const context = ({ fake, kernel }: ReturnType<typeof setup>): KernelContext => ({
  pluginId: 'lobby',
  host: {
    getState: kernel.host.getState,
    getInitialState: kernel.host.getInitialState,
    subscribe: kernel.host.subscribe,
    setSkin: (id) => kernel.host.setSkin(id),
    openModal: (entry) => kernel.host.openModal(entry),
    closeModal: () => kernel.host.closeModal(),
    toggleSidebar: (id) => kernel.host.toggleSidebar(id),
    launchGame: (id, room, player) => kernel.host.launchGame(id, room, player),
    exitGame: () => kernel.host.exitGame(),
    toast: (message, options) => kernel.host.toast('lobby', message, options),
  },
  session: fake.readable,
  team: kernel.team,
  events: kernel.events,
  slots: { register: vi.fn(() => vi.fn()) },
})

beforeEach(() => {
  vi.clearAllMocks()
  harness.config = null
  harness.talkAt.mockReturnValue(false)
})

test('NPC rendering cannot add targets to player projectiles', async () => {
  const fixture = setup()
  const { kernel, lobby } = fixture
  const ctx = context(fixture)
  const players: LobbyEntity[] = [
    {
      id: 'shooter',
      spec: { presetId: 'default' },
      motion: { px: 26, py: 17, facing: 'right', moving: false, frame: 0 },
    },
    {
      id: 'victim',
      spec: { presetId: 'default' },
      motion: { px: 31, py: 17, facing: 'left', moving: false, frame: 0 },
    },
  ]
  const snapshot = { ...lobby.get(), entities: players }
  vi.spyOn(lobby, 'get').mockReturnValue(snapshot)
  vi.spyOn(lobby, 'update').mockImplementation(() => {})
  harness.updateResidents.mockReturnValue([
    { id: 'resident-npc:in-the-line-of-fire', motion: { px: 28, py: 17 } },
  ])
  const stop = mountLobby({ dataset: {} } as HTMLElement, ctx, lobby)
  try {
    await Promise.resolve()
    harness.config!.onFrame?.(16)
    expect(harness.updateResidents).toHaveBeenCalled()
    expect(harness.setEntities).toHaveBeenLastCalledWith(players)
    const targets = players.map(({ id, motion }) => ({ id, x: motion.px, y: motion.py }))
    for (const kind of ['fire', 'water', 'snow'] as const) {
      const flight = launchProjectile({ ownerId: 'shooter', kind, x: 26, y: 17, angleDeg: 0 })
      expect(advanceProjectile(flight, 1000, { isWalkable: () => true }, targets)).toEqual({
        status: 'hit',
        entityId: 'victim',
      })
    }
  } finally {
    stop()
    lobby.dispose()
    kernel.dispose()
  }
})

test('NPC clicks preserve Move sign destinations and actual projectile aim points', () => {
  const fixture = setup()
  const { kernel, lobby } = fixture
  const ctx = context(fixture)
  const click = vi.spyOn(lobby, 'click').mockImplementation(() => {})
  const stop = mountLobby({ dataset: {} } as HTMLElement, ctx, lobby)
  const point = { x: 28, y: 17 }
  const sign = { x: 11, y: 17 }
  try {
    harness.talkAt.mockReturnValue(true)
    harness.config!.onPointerDown?.(point, sign)
    expect(click).not.toHaveBeenCalled()
    lobby.selectProjectile('fire')
    harness.config!.onPointerDown?.(point, sign)
    expect(click).toHaveBeenLastCalledWith(point)
    expect(harness.talkAt).toHaveBeenCalledTimes(1)
    lobby.selectProjectile(null)
    harness.talkAt.mockReturnValue(false)
    harness.config!.onPointerDown?.(point, sign)
    expect(click).toHaveBeenLastCalledWith(sign)
  } finally {
    stop()
    lobby.dispose()
    kernel.dispose()
  }
})
