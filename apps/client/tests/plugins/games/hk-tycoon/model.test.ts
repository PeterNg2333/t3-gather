import { describe, expect, it } from 'vitest'
import type { Teammate } from '@/kernel/sdk.ts'
import type { User } from '@/shared/types.ts'
import {
  computeCashDeltas,
  describeTransition,
  explainBuildBlock,
  groupProgressForTile,
  listBuildableTileIds,
  standingsByNetWorth,
} from '@/plugins/games/hk-tycoon/model/activity.helper.ts'
import { BOARD_TILES, GROUP_TILE_IDS } from '@/plugins/games/hk-tycoon/model/board.catalog.ts'
import { stepBotTurn } from '@/plugins/games/hk-tycoon/model/bot.helper.ts'
import { CHANCE_CARDS, CHEST_CARDS } from '@/plugins/games/hk-tycoon/model/cards.catalog.ts'
import { applyCardEffect } from '@/plugins/games/hk-tycoon/model/card-effect.helper.ts'
import {
  FREE_PARKING_TILE_ID,
  GO_SALARY,
  HK_TYCOON_CANVAS,
  HOTEL_LEVEL,
  JAIL_BAIL,
  JAIL_TILE_ID,
  MAX_PLAYERS,
  PIECE_IDS,
  QUICK_MODE_MAX_ROUNDS,
  STARTING_CASH_STANDARD,
} from '@/plugins/games/hk-tycoon/model/constants.ts'
import {
  buildCostForTile,
  canBuildOnTile,
  canMortgageTile,
  computePortfolio,
  computeRent,
  unmortgageCost,
} from '@/plugins/games/hk-tycoon/model/economy.helper.ts'
import { readGameState, type GameState } from '@/plugins/games/hk-tycoon/model/game.dto.ts'
import {
  addBot,
  createLobbyGame,
  joinLobby,
  leaveLobby,
  removeBot,
  resetToLobby,
  startGame,
  updatePlayerLoadout,
  updateSettings,
} from '@/plugins/games/hk-tycoon/model/lobby.reducer.ts'
import {
  formatCash,
  hkText,
  homeStyleLabel,
  pieceLabel,
  tileName,
} from '@/plugins/games/hk-tycoon/model/locale.helper.ts'
import { deterministicDice } from '@/plugins/games/hk-tycoon/model/rng.helper.ts'
import { proposeTrade, respondTrade } from '@/plugins/games/hk-tycoon/model/trade.reducer.ts'
import {
  buildHouse,
  buyCurrentTile,
  declareBankruptcy,
  declineCurrentTile,
  endTurn,
  mortgageTile,
  payJailBail,
  redeemJailFreeCard,
  rollDice,
  sellHouse,
  unmortgageTile,
} from '@/plugins/games/hk-tycoon/model/turn.reducer.ts'
import {
  appearanceRefKey,
  resolveLiveAppearance,
} from '@/plugins/games/hk-tycoon/overlay/tycoon-overlay.hooks.ts'
import {
  BOARD_METRICS,
  CENTER_DICE_POS,
  CENTER_DIORAMA_POS,
  INNER_BOARD,
  TILE_GEOMETRIES,
  facingForTile,
  tycoonCanvasLayout,
} from '@/plugins/games/hk-tycoon/scene/board-layout.helper.ts'
import {
  PIXEL_BUILDING_SPRITES,
  PIXEL_PALETTE,
  PIXEL_PIECE_SPRITES,
} from '@/plugins/games/hk-tycoon/scene/pixel-art.catalog.ts'

const makeUser = (uid: string, displayName: string): User => ({
  uid,
  displayName,
  avatar: { presetId: 'default', pattern: 'none' },
})

const startTwoPlayerMatch = (now = 1_700_000_000_000): GameState => {
  const alice = makeUser('alice', 'Alice')
  const bob = makeUser('bob', 'Bob')
  const lobby = joinLobby(createLobbyGame(alice, now), bob, now + 10)
  return startGame(lobby, alice.uid, now + 20)
}

describe('hk-tycoon model', () => {
  it('defines 40 unique tiles, bilingual catalogs, and clean canvas geometry', () => {
    expect(BOARD_TILES).toHaveLength(40)
    expect(TILE_GEOMETRIES).toHaveLength(40)
    expect(CHANCE_CARDS.length).toBeGreaterThanOrEqual(10)
    expect(CHEST_CARDS.length).toBeGreaterThanOrEqual(10)
    expect(tileName('en', BOARD_TILES[39])).toBe('The Peak')
    expect(tileName('tc', BOARD_TILES[39])).toBe('太平山')
    expect(pieceLabel('tc', 'avatar')).toBe('我的角色')
    expect(homeStyleLabel('en', 'classic')).toBe('Classic Home')
    expect(hkText('en', 'deedCount', { deeds: 3 })).toBe('3 Deeds')
    expect(formatCash(-250)).toBe('-$250')
    expect(facingForTile(0)).toBe('left')
    expect(facingForTile(12)).toBe('up')
    expect(facingForTile(25)).toBe('right')
    expect(facingForTile(35)).toBe('down')
    expect(tycoonCanvasLayout(390, 320).scale).toBeGreaterThan(0)
    expect(tycoonCanvasLayout(0, 0).scale).toBe(1)

    expect(BOARD_METRICS.originX).toBeGreaterThanOrEqual(0)
    expect(BOARD_METRICS.originY).toBeGreaterThanOrEqual(0)
    expect(BOARD_METRICS.originX + BOARD_METRICS.boardSize).toBeLessThanOrEqual(
      HK_TYCOON_CANVAS.width,
    )
    expect(BOARD_METRICS.originY + BOARD_METRICS.boardSize).toBeLessThanOrEqual(
      HK_TYCOON_CANVAS.height,
    )
    for (const geo of TILE_GEOMETRIES) {
      expect(geo.x).toBeGreaterThanOrEqual(0)
      expect(geo.y).toBeGreaterThanOrEqual(0)
      expect(geo.x + geo.w).toBeLessThanOrEqual(HK_TYCOON_CANVAS.width)
      expect(geo.y + geo.h).toBeLessThanOrEqual(HK_TYCOON_CANVAS.height)
    }
    expect(CENTER_DIORAMA_POS.y).toBeGreaterThan(INNER_BOARD.y)
    expect(CENTER_DICE_POS.y + 42).toBeLessThanOrEqual(INNER_BOARD.y + INNER_BOARD.h)
    expect(CENTER_DIORAMA_POS.y + 110).toBeLessThan(CENTER_DICE_POS.y - 42)
  })

  it('handles lobby join, loadout customization, bot limits, leave, and start', () => {
    const alice = makeUser('alice', 'Alice')
    const bob = makeUser('bob', 'Bob')
    let state = createLobbyGame(alice, 100)
    expect(startGame(state, alice.uid, 101).status).toBe('lobby')

    state = updatePlayerLoadout(state, alice.uid, { piece: 'taxi', homeStyle: 'hk-deluxe' }, 102)
    expect(state.players[0]?.piece).toBe('taxi')
    expect(state.players[0]?.homeStyle).toBe('hk-deluxe')

    state = joinLobby(state, bob, 103)
    state = addBot(state, alice.uid, 104)
    state = addBot(state, alice.uid, 105)
    state = addBot(state, alice.uid, 106)
    expect(state.players).toHaveLength(MAX_PLAYERS)

    state = removeBot(state, alice.uid, 'bot-t3', 107)
    expect(state.players).toHaveLength(3)

    const left = leaveLobby(state, bob.uid, 108)
    expect(left?.players.some((p) => p.uid === bob.uid)).toBe(false)

    const soloLobby = createLobbyGame(alice, 100)
    expect(leaveLobby(soloLobby, alice.uid, 110)).toBeNull()

    const started = startGame(
      updateSettings(left as GameState, alice.uid, { mode: 'quick' }, 109),
      alice.uid,
      110,
    )
    expect(started.status).toBe('playing')
    expect(started.players[0]?.cash).toBe(1200)
    expect(resetToLobby(started, alice.uid, 120).status).toBe('lobby')
  })

  it('produces deterministic dice rolls and enforces buy, decline, and rent rules', () => {
    const dA = deterministicDice(42, 7, 1000)
    const dB = deterministicDice(42, 7, 1000)
    expect(dA).toEqual(dB)
    expect(dA.d1).toBeGreaterThanOrEqual(1)
    expect(dA.d1).toBeLessThanOrEqual(6)

    const match = startTwoPlayerMatch()
    const landed: GameState = {
      ...match,
      phase: 'buy-prompt',
      players: match.players.map((p, i) => (i === 0 ? { ...p, pos: 39 } : p)),
    }
    const bought = buyCurrentTile(landed, 'alice', 2000)
    expect(bought.owned['39']?.ownerUid).toBe('alice')
    expect(bought.players[0]?.cash).toBe(STARTING_CASH_STANDARD - 400)

    const declined = declineCurrentTile(landed, 'alice', 2000)
    expect(declined.owned['39']).toBeUndefined()
    expect(declined.phase).toBe('action')

    const monopoly: GameState = {
      ...bought,
      owned: {
        ...bought.owned,
        '37': { ownerUid: 'alice', houses: 0, mortgaged: false },
      },
    }
    expect(computeRent(monopoly, 39, 7)).toBe(100)
    const typhoon: GameState = { ...monopoly, weather: 'typhoon8', weatherRoundsLeft: 1 }
    expect(computeRent(typhoon, 39, 7)).toBe(0)
  })

  it('enforces even building, rate hike multiplier, mortgage, and unmortgage', () => {
    const base = startTwoPlayerMatch()
    const state: GameState = {
      ...base,
      phase: 'action',
      players: base.players.map((p, i) => (i === 0 ? { ...p, cash: 2500 } : p)),
      owned: {
        '1': { ownerUid: 'alice', houses: 0, mortgaged: false },
        '3': { ownerUid: 'alice', houses: 0, mortgaged: false },
      },
    }
    expect(GROUP_TILE_IDS.brown).toEqual([1, 3])
    expect(canBuildOnTile(state, 'alice', 1)).toBe(true)

    const afterBuild1 = buildHouse(state, 'alice', 1, 3000)
    expect(afterBuild1.owned['1']?.houses).toBe(1)
    expect(canBuildOnTile(afterBuild1, 'alice', 1)).toBe(false)
    expect(canBuildOnTile(afterBuild1, 'alice', 3)).toBe(true)
    expect(canMortgageTile(afterBuild1, 'alice', 3)).toBe(false)

    const hikeState: GameState = { ...afterBuild1, weather: 'rate-hike', weatherRoundsLeft: 2 }
    expect(buildCostForTile(hikeState, 3)).toBe(63)

    const sold = sellHouse(afterBuild1, 'alice', 1, 3010)
    expect(sold.owned['1']?.houses).toBe(0)

    const mortgaged = mortgageTile(sold, 'alice', 1, 3020)
    expect(mortgaged.owned['1']?.mortgaged).toBe(true)
    const redeemed = unmortgageTile(mortgaged, 'alice', 1, 3030)
    expect(redeemed.owned['1']?.mortgaged).toBe(false)
    expect(redeemed.players[0]?.cash).toBe(mortgaged.players[0]!.cash - unmortgageCost(1))
  })

  it('handles jail bail, jail pass, cards, trades, bankruptcy, and quick-mode finish', () => {
    const base = startTwoPlayerMatch()
    const jailed: GameState = {
      ...base,
      phase: 'roll',
      players: base.players.map((p, i) =>
        i === 0 ? { ...p, pos: JAIL_TILE_ID, jailTurns: 1, jailFreeCards: 1 } : p,
      ),
    }
    const viaCard = redeemJailFreeCard(jailed, 'alice', 4000)
    expect(viaCard.players[0]?.jailTurns).toBe(0)
    expect(viaCard.players[0]?.jailFreeCards).toBe(0)

    const viaBail = payJailBail(jailed, 'alice', 4001)
    expect(viaBail.players[0]?.jailTurns).toBe(0)
    expect(viaBail.players[0]?.cash).toBe(STARTING_CASH_STANDARD - JAIL_BAIL)

    const goCard = CHANCE_CARDS.find((c) => c.id === 'ch-go')!
    const movedStart: GameState = {
      ...base,
      players: base.players.map((p, i) => (i === 0 ? { ...p, pos: 22 } : p)),
    }
    const cardApplied = applyCardEffect(movedStart, 'alice', goCard)
    expect(cardApplied.state.players[0]?.pos).toBe(0)
    expect(cardApplied.state.players[0]?.cash).toBe(STARTING_CASH_STANDARD + GO_SALARY)

    const withProps: GameState = {
      ...base,
      phase: 'action',
      owned: {
        '1': { ownerUid: 'alice', houses: 0, mortgaged: false },
        '6': { ownerUid: 'bob', houses: 0, mortgaged: false },
      },
    }
    const proposed = proposeTrade(
      withProps,
      'alice',
      { toUid: 'bob', offerTileIds: [1], requestTileIds: [6], offerCash: 50, requestCash: 0 },
      4010,
    )
    expect(proposed.pendingTrade?.toUid).toBe('bob')
    const accepted = respondTrade(proposed, 'bob', true, 4020)
    expect(accepted.owned['1']?.ownerUid).toBe('bob')
    expect(accepted.owned['6']?.ownerUid).toBe('alice')
    expect(accepted.pendingTrade).toBeNull()

    const bankrupt = declareBankruptcy(accepted, 'alice', 4030)
    expect(bankrupt.status).toBe('finished')
    expect(bankrupt.winnerUid).toBe('bob')

    const finalRound: GameState = {
      ...base,
      settings: { ...base.settings, mode: 'quick' },
      round: QUICK_MODE_MAX_ROUNDS,
      turnIndex: 1,
      phase: 'action',
      players: base.players.map((p, i) => (i === 0 ? { ...p, cash: 2400 } : { ...p, cash: 900 })),
    }
    const endedQuick = endTurn(finalRound, 'bob', 4040)
    expect(endedQuick.status).toBe('finished')
    expect(endedQuick.winnerUid).toBe('alice')
  })

  it('executes deterministic AI bot turns and validates stored room state safely', () => {
    const alice = makeUser('alice', 'Alice')
    const lobby = addBot(createLobbyGame(alice, 5000), alice.uid, 5010)
    const match = startGame(lobby, alice.uid, 5020)
    const rolled = rollDice(match, alice.uid, 5030)
    expect(rolled.lastRoll).not.toBeNull()

    const botTurn: GameState = {
      ...match,
      turnIndex: 1,
      phase: 'roll',
      owned: {
        '37': { ownerUid: 'bot-t3', houses: HOTEL_LEVEL, mortgaged: false },
      },
    }
    expect(computePortfolio(botTurn, botTurn.players[1]!).hotels).toBe(1)

    const botStepped = stepBotTurn(botTurn, 5040)
    expect(botStepped).not.toBeNull()
    expect(botStepped?.revision).toBe(botTurn.revision + 1)

    expect(readGameState(null)).toBeNull()
    expect(readGameState(botTurn)?.status).toBe('playing')
    expect(() => readGameState({ status: 'playing', players: 'bad' })).toThrow()
  })

  it('computes cash deltas, bilingual activity entries, build hints, and standings', () => {
    const alice = makeUser('alice', 'Alice')
    const bob = makeUser('bob', 'Bob')
    const lobby = joinLobby(createLobbyGame(alice, 6000), bob, 6010)
    const started = startGame(lobby, alice.uid, 6020)

    const startLog = describeTransition(lobby, started, 'en')
    expect(startLog[0]?.text).toContain('Match started')
    expect(describeTransition(lobby, started, 'tc')[0]?.text).toContain('正式開局')

    const landedBuy: GameState = {
      ...started,
      phase: 'buy-prompt',
      players: started.players.map((p, i) => (i === 0 ? { ...p, pos: 1 } : p)),
    }
    const bought = buyCurrentTile(landedBuy, 'alice', 6030)
    expect(computeCashDeltas(landedBuy, bought)).toEqual([{ uid: 'alice', delta: -60, tilePos: 1 }])
    expect(describeTransition(landedBuy, bought, 'en')[0]?.text).toContain('Cheung Chau')

    const taxPrev: GameState = {
      ...started,
      phase: 'roll',
      players: started.players.map((p, i) => (i === 0 ? { ...p, pos: 0 } : p)),
    }
    const taxNext: GameState = {
      ...taxPrev,
      revision: taxPrev.revision + 1,
      phase: 'action',
      lastRoll: { d1: 1, d2: 3, isDoubles: false },
      pot: 200,
      players: taxPrev.players.map((p, i) => (i === 0 ? { ...p, pos: 4, cash: p.cash - 200 } : p)),
    }
    expect(
      describeTransition(taxPrev, taxNext, 'en').some((item) => item.text.includes('Stamp Duty')),
    ).toBe(true)

    const potPrev: GameState = {
      ...taxNext,
      phase: 'roll',
      pot: 200,
      players: taxNext.players.map((p, i) => (i === 0 ? { ...p, pos: 8 } : p)),
    }
    const potNext: GameState = {
      ...potPrev,
      revision: potPrev.revision + 1,
      phase: 'action',
      lastRoll: { d1: 6, d2: 6, isDoubles: true },
      pot: 0,
      players: potPrev.players.map((p, i) =>
        i === 0 ? { ...p, pos: FREE_PARKING_TILE_ID, cash: p.cash + 200 } : p,
      ),
    }
    expect(
      describeTransition(potPrev, potNext, 'en').some((item) => item.text.includes('Break Pot')),
    ).toBe(true)

    const rentPrev: GameState = {
      ...started,
      phase: 'roll',
      owned: { '39': { ownerUid: 'bob', houses: 0, mortgaged: false } },
    }
    const rentNext: GameState = {
      ...rentPrev,
      revision: rentPrev.revision + 1,
      phase: 'action',
      lastRoll: { d1: 3, d2: 4, isDoubles: false },
      players: rentPrev.players.map((p, i) => {
        if (i === 0) return { ...p, pos: 39, cash: p.cash - 50 }
        return { ...p, cash: p.cash + 50 }
      }),
    }
    expect(
      describeTransition(rentPrev, rentNext, 'en').some((item) => item.text.includes('rent')),
    ).toBe(true)

    const soloOwned: GameState = {
      ...started,
      phase: 'action',
      owned: { '1': { ownerUid: 'alice', houses: 0, mortgaged: false } },
    }
    expect(explainBuildBlock(soloOwned, 'alice', 0)).toBe('not-property')
    expect(explainBuildBlock(soloOwned, 'alice', 3)).toBe('not-owner')
    expect(explainBuildBlock(soloOwned, 'alice', 1)).toBe('not-monopoly')
    expect(listBuildableTileIds(soloOwned, 'alice')).toEqual([])
    expect(groupProgressForTile(soloOwned, 'alice', 3)).toEqual({
      owned: 1,
      total: 2,
      isMonopoly: false,
      willCompleteMonopoly: true,
    })

    const monopolyState: GameState = {
      ...soloOwned,
      owned: {
        '1': { ownerUid: 'alice', houses: 1, mortgaged: false },
        '3': { ownerUid: 'alice', houses: 0, mortgaged: false },
      },
    }
    expect(explainBuildBlock(monopolyState, 'alice', 1)).toBe('uneven')
    expect(explainBuildBlock(monopolyState, 'alice', 3)).toBe('ok')
    expect(listBuildableTileIds(monopolyState, 'alice')).toEqual([3])

    const lowCashState: GameState = {
      ...monopolyState,
      players: monopolyState.players.map((p, i) => (i === 0 ? { ...p, cash: 10 } : p)),
    }
    expect(explainBuildBlock(lowCashState, 'alice', 3)).toBe('low-cash')

    const ranked = standingsByNetWorth({
      ...monopolyState,
      players: monopolyState.players.map((p, i) =>
        i === 0 ? { ...p, cash: 100, bankrupt: true } : { ...p, cash: 50 },
      ),
    })
    expect(ranked[0]?.player.uid).toBe('bob')
    expect(ranked[1]?.player.uid).toBe('alice')

    const boughtBuilt = buildHouse(monopolyState, 'alice', 3, 6040)
    expect(describeTransition(monopolyState, boughtBuilt, 'en')[0]?.text).toContain('built a house')

    const traded = respondTrade(
      proposeTrade(
        {
          ...started,
          phase: 'action',
          owned: {
            '1': { ownerUid: 'alice', houses: 0, mortgaged: false },
            '6': { ownerUid: 'bob', houses: 0, mortgaged: false },
          },
        },
        'alice',
        { toUid: 'bob', offerTileIds: [1], requestTileIds: [6], offerCash: 0, requestCash: 0 },
        6050,
      ),
      'bob',
      true,
      6060,
    )
    expect(
      describeTransition(
        proposeTrade(
          {
            ...started,
            phase: 'action',
            owned: {
              '1': { ownerUid: 'alice', houses: 0, mortgaged: false },
              '6': { ownerUid: 'bob', houses: 0, mortgaged: false },
            },
          },
          'alice',
          { toUid: 'bob', offerTileIds: [1], requestTileIds: [6], offerCash: 0, requestCash: 0 },
          6050,
        ),
        traded,
        'en',
      )[0]?.text,
    ).toContain('traded with')
  })

  it('resolves live custom player appearances and keeps pixel sprite grids rectangular', () => {
    const staleAvatar = { presetId: 'avatar-1' }
    const customAvatar = {
      presetId: 'avatar-1',
      customImageUrl: 'https://example.com/alice-custom.png',
    }
    const personalRef = {
      source: 'personal' as const,
      ownerUid: 'alice',
      packageId: 'pkg-1',
      versionId: 'v1',
    }
    const teammate: Teammate = {
      uid: 'alice',
      displayName: 'Alice',
      avatar: customAvatar,
      appearanceRef: personalRef,
      online: true,
      location: null,
      isSelf: true,
    }
    const liveSelf = resolveLiveAppearance(
      { me: { uid: 'alice', displayName: 'Alice', avatar: staleAvatar } },
      [teammate],
      { uid: 'alice', isBot: false, avatar: staleAvatar },
    )
    expect(liveSelf.avatar.customImageUrl).toBe('https://example.com/alice-custom.png')
    expect(liveSelf.appearanceRef).toEqual(personalRef)

    const fallbackSelf = resolveLiveAppearance(
      {
        me: {
          uid: 'alice',
          displayName: 'Alice',
          avatar: customAvatar,
          appearanceRef: personalRef,
        },
      },
      [],
      { uid: 'alice', isBot: false, avatar: staleAvatar },
    )
    expect(fallbackSelf.avatar.customImageUrl).toBe('https://example.com/alice-custom.png')
    expect(fallbackSelf.appearanceRef).toEqual(personalRef)

    const botResult = resolveLiveAppearance(
      { me: { uid: 'alice', displayName: 'Alice', avatar: customAvatar } },
      [teammate],
      { uid: 'bot-t3', isBot: true, avatar: { presetId: 'avatar-2' } },
    )
    expect(botResult.appearanceRef).toBeUndefined()
    expect(botResult.avatar.presetId).toBe('avatar-2')

    expect(
      appearanceRefKey({ source: 'personal', ownerUid: 'alice', packageId: 'p1', versionId: 'v1' }),
    ).toBe(
      appearanceRefKey({ source: 'personal', ownerUid: 'alice', packageId: 'p1', versionId: 'v1' }),
    )
    expect(appearanceRefKey({ source: 'official', packageId: 'hero', versionId: 'v2' })).toBe(
      appearanceRefKey({ source: 'official', packageId: 'hero', versionId: 'v2' }),
    )
    expect(appearanceRefKey({ source: 'default' })).toBe('default')

    const nonAvatarPieces = PIECE_IDS.filter((piece) => piece !== 'avatar')
    for (const piece of nonAvatarPieces) {
      const grid = PIXEL_PIECE_SPRITES[piece]
      expect(grid.length).toBeGreaterThan(0)
      const width = grid[0]!.length
      for (const row of grid) {
        expect(row.length).toBe(width)
        for (const ch of row) {
          expect(ch === '.' || ch in PIXEL_PALETTE).toBe(true)
        }
      }
    }
    for (const key of ['house', 'hotel', 't3hq', 'mtr'] as const) {
      const grid = PIXEL_BUILDING_SPRITES[key]
      expect(grid.length).toBeGreaterThan(0)
      const width = grid[0]!.length
      for (const row of grid) {
        expect(row.length).toBe(width)
        for (const ch of row) {
          expect(ch === '.' || ch in PIXEL_PALETTE).toBe(true)
        }
      }
    }
  })
})
