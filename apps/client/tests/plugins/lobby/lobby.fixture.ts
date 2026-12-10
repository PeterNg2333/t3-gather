import { vi } from 'vitest'
import {
  createKernel,
  type KernelContext,
  type ReceivePosition,
  type ReceiveProjectile,
  type RosterEntry,
  type SkinPlugin,
} from '@/kernel/sdk.ts'
import type { LobbyLayout } from '@/shared/lobby/layout.dto.ts'
import { LobbyService } from '@/plugins/lobby/lobby.service.ts'
import { createFakeSession } from '@tests/kernel/host/session.fixture.ts'

const TEST_SKIN: SkinPlugin = {
  kind: 'skin',
  id: 'default',
  name: 'Test',
  tokens: {},
  lobby: {
    tileSize: 32,
    floor: { asset: 'floor' },
    wall: { asset: 'floor' },
    portal: { asset: 'floor' },
    manifest: { assets: { floor: { kind: 'image', url: '/floor.png' } } },
  },
}

const INTERACTIVE_LAYOUT: LobbyLayout = {
  rows: ['##########', '#S.......#', '#........#', '#........#', '#........#', '##########'],
  portals: {},
  objects: [
    {
      id: 'seat',
      asset: 'table',
      x: 5,
      y: 2,
      w: 2,
      h: 1,
      solid: true,
      interaction: { kind: 'seat', label: 'Shared table', facing: 'down' },
    },
    {
      id: 'cafe',
      asset: 'counter',
      x: 2,
      y: 4,
      w: 1,
      h: 1,
      solid: true,
      interaction: { kind: 'reaction', label: 'Cafe', text: 'Coffee break', reaction: 'water' },
    },
    {
      id: 'farm',
      asset: 'sign',
      x: 7,
      y: 3,
      w: 1,
      h: 1,
      interaction: { kind: 'game', label: 'Farm', gameId: 'qq-farm' },
    },
  ],
}

const setup = (layout?: LobbyLayout, alternate?: LobbyLayout) => {
  const fake = createFakeSession()
  let now = 1000
  let receivePosition!: ReceivePosition
  let receiveProjectile!: ReceiveProjectile
  const stopPosition = vi.fn()
  const stopProjectile = vi.fn()
  const publishPosition = vi.fn()
  const throwProjectile = vi.fn(() => true)
  const details = new Map<string, (entry: RosterEntry | null) => void>()
  const stopDetails = vi.fn()
  Object.assign(fake.presence, {
    now: () => now,
    publishPosition,
    throwProjectile,
    watchStatus: vi.fn((uid: string, receive: (entry: RosterEntry | null) => void) => {
      details.set(uid, receive)
      return () => {
        details.delete(uid)
        stopDetails(uid)
      }
    }),
    watchPositions: vi.fn((receive: ReceivePosition) => {
      receivePosition = receive
      return stopPosition
    }),
    watchProjectiles: vi.fn((receive: ReceiveProjectile) => {
      receiveProjectile = receive
      return stopProjectile
    }),
  })
  const kernel = createKernel({ initialSkinId: 'default', session: fake.readable })
  kernel.host.boot([
    { ...TEST_SKIN, lobby: { ...TEST_SKIN.lobby, layout } },
    { ...TEST_SKIN, id: 'alternate', lobby: { ...TEST_SKIN.lobby, layout: alternate } },
    {
      kind: 'game',
      id: 'qq-farm',
      name: 'Farm',
      icon: 'F',
      defaultRoomId: 'team-farm',
      layout: 'scene',
      load: async () => ({ mount: () => () => {} }),
    },
  ])
  const ctx = {
    host: kernel.host,
    session: fake.readable,
    team: kernel.team,
    events: kernel.events,
  } as unknown as KernelContext
  const lobby = new LobbyService(ctx)
  const renderer = {
    projectile: vi.fn(),
    reaction: vi.fn(),
    damage: vi.fn(),
    badges: vi.fn(),
    effect: vi.fn(() => true),
  }
  lobby.attach(renderer)
  return {
    fake,
    kernel,
    lobby,
    renderer,
    publishPosition,
    throwProjectile,
    stopPosition,
    stopProjectile,
    stopDetails,
    status: (uid: string, entry: RosterEntry | null) => details.get(uid)?.(entry),
    setNow: (next: number) => {
      now = next
    },
    position: (...args: Parameters<ReceivePosition>) => receivePosition(...args),
    shot: (...args: Parameters<ReceiveProjectile>) => receiveProjectile(...args),
  }
}

export { INTERACTIVE_LAYOUT, setup }
