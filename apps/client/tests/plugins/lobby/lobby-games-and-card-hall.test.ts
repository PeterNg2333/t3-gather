import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test, vi } from 'vitest'
import {
  createKernel,
  type AnyGamePlugin,
  type GameBase,
  type KernelContext,
} from '@/kernel/sdk.ts'
import bigTwoPlugin from '@/plugins/games/big-two/plugin.ts'
import fortunePlugin from '@/plugins/games/fortune/plugin.ts'
import hkTycoonPlugin from '@/plugins/games/hk-tycoon/plugin.ts'
import personalBasePlugin from '@/plugins/games/personal-base/plugin.ts'
import qqFarmPlugin from '@/plugins/games/qq-farm/plugin.ts'
import texasHoldemPlugin from '@/plugins/games/texas-holdem/plugin.ts'
import tomatoKingdomPlugin from '@/plugins/games/tomato-kingdom/plugin.ts'
import waterBalloonPlugin from '@/plugins/games/water-balloon-arena/plugin.ts'
import { launchCardHallGame, resolveCardHallGames } from '@/plugins/lobby/card-hall.helper.ts'
import { CardHallDialog } from '@/plugins/lobby/CardHallDialog.tsx'
import { LobbyGames } from '@/plugins/lobby/LobbyGames.tsx'
import { LobbyService } from '@/plugins/lobby/lobby.service.ts'
import { officeMap } from '@/plugins/lobby/office.map.ts'
import defaultSkin from '@/plugins/skins/default/plugin.ts'
import { createFakeSession } from '@tests/kernel/host/session.fixture.ts'

const stubGame = (overrides: Partial<GameBase> & { id: string; name: string }): AnyGamePlugin => ({
  kind: 'game',
  icon: '🎮',
  defaultRoomId: 'lobby',
  layout: 'panel',
  View: () => null,
  ...overrides,
})

const bootGamesKernel = (plugins: readonly AnyGamePlugin[]) => {
  const fake = createFakeSession()
  const kernel = createKernel({ initialSkinId: 'default', session: fake.readable })
  kernel.host.boot([defaultSkin, ...plugins])
  const ctx = {
    host: kernel.host,
    session: fake.readable,
    team: kernel.team,
    events: kernel.events,
  } as unknown as KernelContext
  return { kernel, ctx }
}

describe('LobbyGames thumbnails and fallback', () => {
  test('installed game plugins provide thumbnail assets except tomato-kingdom', () => {
    for (const plugin of [
      bigTwoPlugin,
      texasHoldemPlugin,
      qqFarmPlugin,
      hkTycoonPlugin,
      personalBasePlugin,
      waterBalloonPlugin,
      fortunePlugin,
    ]) {
      expect(typeof plugin.thumbnail).toBe('string')
      expect(plugin.thumbnail?.length).toBeGreaterThan(0)
    }
    expect(tomatoKingdomPlugin.thumbnail).toBeUndefined()
  })

  test('renders thumbnail images when provided and falls back to emoji when absent', () => {
    const { kernel, ctx } = bootGamesKernel([
      stubGame({
        id: 'with-thumb',
        name: 'With Thumb',
        icon: '🌾',
        thumbnail: '/assets/with-thumb.webp',
      }),
      stubGame({
        id: 'emoji-only',
        name: 'Emoji Only',
        icon: '🍅',
      }),
      stubGame({
        id: 'empty-thumb',
        name: 'Empty Thumb',
        icon: '🎲',
        thumbnail: '',
      }),
    ])
    const html = renderToStaticMarkup(createElement(LobbyGames, { ctx }))
    expect(html).toContain('src="/assets/with-thumb.webp"')
    expect(html).toContain('With Thumb')
    expect(html).not.toContain('>🌾<')
    expect(html).toContain('>🍅<')
    expect(html).toContain('Emoji Only')
    expect(html).toContain('>🎲<')
    expect(html).toContain('Empty Thumb')
    expect(html.match(/<img /g)).toHaveLength(1)
    kernel.dispose()
  })

  test('hides Games launcher while a game is active', () => {
    const { kernel, ctx } = bootGamesKernel([bigTwoPlugin])
    kernel.host.launchGame(bigTwoPlugin.id, bigTwoPlugin.defaultRoomId)
    expect(renderToStaticMarkup(createElement(LobbyGames, { ctx }))).toBe('')
    kernel.dispose()
  })
})

describe('Card Hall shared lobby entry', () => {
  test('entering the Card Hall opens a modal listing Big Two and Texas Holdem and launches the chosen game', () => {
    const fake = createFakeSession()
    Object.assign(fake.presence, {
      now: () => 1000,
      publishPosition: vi.fn(),
      throwProjectile: vi.fn(() => true),
      watchStatus: vi.fn(() => vi.fn()),
      watchPositions: vi.fn(() => vi.fn()),
      watchProjectiles: vi.fn(() => vi.fn()),
    })
    const kernel = createKernel({ initialSkinId: 'default', session: fake.readable })
    kernel.host.boot([
      {
        ...defaultSkin,
        lobby: {
          ...defaultSkin.lobby,
          layout: officeMap(),
        },
      },
      bigTwoPlugin,
      texasHoldemPlugin,
    ])
    const ctx = {
      host: kernel.host,
      session: fake.readable,
      team: kernel.team,
      events: kernel.events,
    } as unknown as KernelContext
    const lobby = new LobbyService(ctx)

    lobby.click({ x: 5, y: 15 })
    for (let step = 0; step < 30; step += 1) lobby.update(250, null)

    const modal = kernel.host.getState().modal
    expect(modal?.id).toBe('card-hall')
    expect(modal?.title).toBe('Card Hall')
    expect(kernel.host.getState().activeGame).toBeNull()

    const html = renderToStaticMarkup(createElement(modal!.Component))
    expect(html).toContain('鋤大Dee')
    expect(html).toContain('Texas Hold&#x27;em')
    expect(html.match(/<img /g)).toHaveLength(2)

    const choices = resolveCardHallGames(kernel.host.getState().games, [
      'big-two',
      'texas-holdem',
      'missing-game',
    ])
    expect(choices.map((game) => game.id)).toEqual(['big-two', 'texas-holdem'])

    launchCardHallGame(ctx.host, choices[0])
    expect(kernel.host.getState().modal).toBeNull()
    expect(kernel.host.getState().activeGame).toEqual({
      gameId: 'big-two',
      roomId: 'lobby',
    })

    kernel.host.exitGame()
    launchCardHallGame(ctx.host, choices[1])
    expect(kernel.host.getState().activeGame).toEqual({
      gameId: 'texas-holdem',
      roomId: 'lobby',
    })

    lobby.dispose()
    kernel.dispose()
  })

  test('renders an empty state when none of the configured card games are installed', () => {
    const { kernel, ctx } = bootGamesKernel([])
    const html = renderToStaticMarkup(
      createElement(CardHallDialog, { ctx, gameIds: ['big-two', 'texas-holdem'] }),
    )
    expect(html).toContain('No card games are available right now.')
    kernel.dispose()
  })
})
