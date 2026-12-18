import type { Dispose, GameRoom } from '@/kernel/sdk.ts'
import type { HkTycoonCommand } from '../channel.types.ts'
import { stepBotTurn } from '../model/bot.helper.ts'
import { BOT_STEP_DELAY_MS } from '../model/constants.ts'
import type { GameState } from '../model/game.dto.ts'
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
} from '../model/lobby.reducer.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'
import { proposeTrade, respondTrade } from '../model/trade.reducer.ts'
import {
  activePlayerOf,
  buildHouse,
  buyCurrentTile,
  declareBankruptcy,
  declineCurrentTile,
  dismissCard,
  endTurn,
  mortgageTile,
  payJailBail,
  redeemJailFreeCard,
  rollDice,
  sellHouse,
  unmortgageTile,
} from '../model/turn.reducer.ts'
import { tycoonRoom } from './tycoon-room.service.ts'

const applyLobbyCommand = (
  current: GameState | null,
  command: HkTycoonCommand,
  runtime: HkTycoonRuntime,
  now: number,
): GameState | null | undefined => {
  const uid = runtime.me.uid
  if (command.type === 'join') {
    return current ? joinLobby(current, runtime.me, now) : createLobbyGame(runtime.me, now)
  }
  if (!current) return undefined
  if (command.type === 'leave') return leaveLobby(current, uid, now)
  if (command.type === 'loadout') {
    return updatePlayerLoadout(
      current,
      uid,
      { piece: command.piece, homeStyle: command.homeStyle },
      now,
    )
  }
  if (command.type === 'settings') return updateSettings(current, uid, command.patch, now)
  if (command.type === 'add-bot') return addBot(current, uid, now)
  if (command.type === 'remove-bot') return removeBot(current, uid, command.botUid, now)
  if (command.type === 'start') return startGame(current, uid, now)
  if (command.type === 'reset') return resetToLobby(current, uid, now)
  return undefined
}

const applyPropertyCommand = (
  current: GameState,
  command: HkTycoonCommand,
  uid: string,
  now: number,
): GameState | undefined => {
  if (command.type === 'buy') return buyCurrentTile(current, uid, now)
  if (command.type === 'decline') return declineCurrentTile(current, uid, now)
  if (command.type === 'build') return buildHouse(current, uid, command.tileId, now)
  if (command.type === 'sell') return sellHouse(current, uid, command.tileId, now)
  if (command.type === 'mortgage') return mortgageTile(current, uid, command.tileId, now)
  if (command.type === 'unmortgage') return unmortgageTile(current, uid, command.tileId, now)
  if (command.type === 'propose-trade') return proposeTrade(current, uid, command.draft, now)
  if (command.type === 'respond-trade') return respondTrade(current, uid, command.accept, now)
  return undefined
}

const applyTurnCommand = (
  current: GameState,
  command: HkTycoonCommand,
  uid: string,
  now: number,
): GameState => {
  const propResult = applyPropertyCommand(current, command, uid, now)
  if (propResult) return propResult
  if (command.type === 'roll') return rollDice(current, uid, now)
  if (command.type === 'pay-bail') return payJailBail(current, uid, now)
  if (command.type === 'use-bail-card') return redeemJailFreeCard(current, uid, now)
  if (command.type === 'bankrupt') return declareBankruptcy(current, uid, now)
  if (command.type === 'end-turn') return endTurn(current, uid, now)
  if (command.type === 'dismiss-card') return dismissCard(current, uid, now)
  return current
}

class HkTycoonSession {
  private readonly room: GameRoom<GameState | null>
  private state: GameState | null = null
  private disposed = false
  private unsubscribe: Dispose | null = null
  private stopChannelListeners: Dispose[] = []
  private botTimer: ReturnType<typeof setTimeout> | null = null
  private busy = false

  constructor(private readonly runtime: HkTycoonRuntime) {
    this.room = tycoonRoom(runtime.room)
  }

  start(): void {
    if (this.unsubscribe) return
    this.stopChannelListeners = [
      this.runtime.channel.on('dice:clicked', () => {
        void this.dispatch({ type: 'roll' })
      }),
      this.runtime.channel.on('state:request-sync', () => {
        this.runtime.channel.emit('state:changed', this.state)
      }),
      this.runtime.channel.on('cmd:dispatch', (command) => {
        void this.dispatch(command)
      }),
    ]
    this.unsubscribe = this.room.subscribe(
      (next) => {
        this.state = next
        this.runtime.channel.emit('state:changed', next)
        if (next === null) {
          void this.ensureLobby()
          return
        }
        this.scheduleBotStep(next)
      },
      (error) => {
        this.runtime.actions.toast(error.message, { tone: 'error' })
      },
    )
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.clearBotTimer()
    this.unsubscribe?.()
    this.unsubscribe = null
    for (const stop of this.stopChannelListeners) stop()
    this.stopChannelListeners = []
  }

  async ensureLobby(): Promise<void> {
    await this.apply((current, now) => current ?? createLobbyGame(this.runtime.me, now))
  }

  async dispatch(command: HkTycoonCommand): Promise<void> {
    await this.apply((current, now) => {
      const lobbyNext = applyLobbyCommand(current, command, this.runtime, now)
      if (lobbyNext !== undefined) return lobbyNext
      if (!current) return current
      return applyTurnCommand(current, command, this.runtime.me.uid, now)
    })
  }

  private scheduleBotStep(state: GameState): void {
    this.clearBotTimer()
    if (this.disposed || state.status !== 'playing') return
    if (state.hostUid !== this.runtime.me.uid) return
    const botTradeRecipient = state.pendingTrade
      ? state.players.find((player) => player.uid === state.pendingTrade?.toUid && player.isBot)
      : null
    const current = activePlayerOf(state)
    const shouldAct = Boolean(botTradeRecipient || (current && current.isBot && !current.bankrupt))
    if (!shouldAct) return
    const expectedRevision = state.revision
    this.botTimer = setTimeout(() => {
      this.botTimer = null
      if (this.disposed) return
      void this.apply((latest, now) => {
        if (!latest || latest.revision !== expectedRevision) return latest
        return stepBotTurn(latest, now) ?? latest
      })
    }, BOT_STEP_DELAY_MS)
  }

  private clearBotTimer(): void {
    if (this.botTimer !== null) {
      clearTimeout(this.botTimer)
      this.botTimer = null
    }
  }

  private async apply(
    change: (current: GameState | null, now: number) => GameState | null,
  ): Promise<void> {
    if (this.disposed || this.busy) return
    this.busy = true
    try {
      await this.room.transact((current, turn) => change(current, turn.now))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Sync failed.'
      this.runtime.actions.toast(message, { tone: 'error' })
    } finally {
      this.busy = false
    }
  }
}

export { HkTycoonSession }
