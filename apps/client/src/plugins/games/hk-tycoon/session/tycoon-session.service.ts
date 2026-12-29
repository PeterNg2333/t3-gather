import type { Dispose, GameRoom, Teammate } from '@/kernel/sdk.ts'
import type { HkTycoonCommand, RoomSlotSummary } from '../channel.types.ts'
import { stepBotTurn } from '../model/bot.helper.ts'
import {
  BOT_STEP_DELAY_MS,
  HK_TYCOON_DEFAULT_ROOM_ID,
  HK_TYCOON_PLUGIN_ID,
  MAX_PLAYERS,
  ROOM_IDS,
} from '../model/constants.ts'
import { boardThemeOf, type GameState } from '../model/game.dto.ts'
import {
  addBot,
  claimLobbyHost,
  createLobbyGame,
  joinLobby,
  kickLobbyPlayer,
  leaveLobby,
  reclaimAbandonedRoom,
  removeBot,
  resetToLobby,
  startGame,
  updatePlayerLoadout,
  updateSettings,
} from '../model/lobby.reducer.ts'
import type { HkTycoonBoard, HkTycoonRuntime } from '../model/sync.dto.ts'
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

const isTeammateInTycoon = (
  teammates: readonly Teammate[],
  uid: string,
  myUid: string,
): boolean => {
  if (uid === myUid) return true
  const entry = teammates.find((member) => member.uid === uid)
  if (!entry || !entry.online) return false
  return entry.location?.area === 'game' && entry.location.gameId === HK_TYCOON_PLUGIN_ID
}

const isBotDriverFor = (
  state: GameState,
  myUid: string,
  teammates: readonly Teammate[],
): boolean => {
  if (state.hostUid === myUid) return true
  if (isTeammateInTycoon(teammates, state.hostUid, myUid)) return false
  const seatedHumans = state.players.filter((player) => !player.isBot)
  const firstPresent = seatedHumans.find((player) =>
    isTeammateInTycoon(teammates, player.uid, myUid),
  )
  return firstPresent?.uid === myUid
}

const buildRoomSummaries = (
  entries: ReadonlyMap<string, GameState | null>,
  myUid: string,
): RoomSlotSummary[] =>
  ROOM_IDS.map((roomId) => {
    const game = entries.get(roomId) ?? null
    if (!game) {
      return {
        roomId,
        status: 'empty',
        playerCount: 0,
        humanCount: 0,
        theme: 'avengers',
        hasSelf: false,
      }
    }
    return {
      roomId,
      status: game.status,
      playerCount: game.players.length,
      humanCount: game.players.filter((player) => !player.isBot).length,
      theme: boardThemeOf(game),
      hasSelf: game.players.some((player) => player.uid === myUid),
    }
  })

const applyLobbyCommand = (
  current: GameState | null,
  command: HkTycoonCommand,
  runtime: HkTycoonRuntime,
  now: number,
  hostPresent: boolean,
): GameState | null | undefined => {
  const uid = runtime.me.uid
  if (command.type === 'join') {
    return current ? joinLobby(current, runtime.me, now, true) : createLobbyGame(runtime.me, now)
  }
  if (!current) return undefined
  if (command.type === 'leave') return leaveLobby(current, uid, now)
  if (command.type === 'claim-host') return claimLobbyHost(current, uid, now)
  if (command.type === 'kick-player') return kickLobbyPlayer(current, uid, command.targetUid, now)
  if (command.type === 'reclaim-room') return reclaimAbandonedRoom(current, runtime.me, now)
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
  if (command.type === 'reset') return resetToLobby(current, uid, now, !hostPresent)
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
  private room: GameRoom<GameState | null>
  private activeRoomId: string
  private state: GameState | null = null
  private directory = new Map<string, GameState | null>()
  private syncError: string | null = null
  private disposed = false
  private unsubscribeRoom: Dispose | null = null
  private unsubscribeDirectory: Dispose | null = null
  private unsubscribePresence: Dispose | null = null
  private stopChannelListeners: Dispose[] = []
  private botTimer: ReturnType<typeof setTimeout> | null = null
  private queue: Promise<void> = Promise.resolve()
  private readonly optedOutRooms = new Set<string>()
  private autoJoinAttemptedForRoom: string | null = null

  constructor(private readonly runtime: HkTycoonRuntime) {
    this.activeRoomId = HK_TYCOON_DEFAULT_ROOM_ID
    this.room = tycoonRoom(runtime.room)
  }

  start(): void {
    if (this.unsubscribeRoom) return
    this.stopChannelListeners = [
      this.runtime.channel.on('dice:clicked', () => {
        void this.dispatch({ type: 'roll' })
      }),
      this.runtime.channel.on('state:request-sync', () => {
        this.emitSyncSnapshot()
      }),
      this.runtime.channel.on('cmd:dispatch', (command) => {
        void this.dispatch(command)
      }),
    ]
    this.unsubscribePresence = this.runtime.teammates.subscribe(() => {
      if (this.state) this.scheduleBotStep(this.state)
    })
    this.unsubscribeDirectory = this.runtime.rooms.watch(
      (rooms) => {
        const nextMap = new Map<string, GameState | null>()
        for (const entry of rooms) {
          nextMap.set(entry.roomId, (entry.board as HkTycoonBoard).game)
        }
        this.directory = nextMap
        this.emitRooms()
      },
      () => undefined,
      'view',
    )
    this.attachRoom(this.activeRoomId)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.clearBotTimer()
    this.unsubscribeRoom?.()
    this.unsubscribeRoom = null
    this.unsubscribeDirectory?.()
    this.unsubscribeDirectory = null
    this.unsubscribePresence?.()
    this.unsubscribePresence = null
    for (const stop of this.stopChannelListeners) stop()
    this.stopChannelListeners = []
  }

  async ensureLobby(): Promise<void> {
    const targetRoomId = this.activeRoomId
    await this.apply(targetRoomId, (current, now) => {
      if (!current) return createLobbyGame(this.runtime.me, now)
      if (
        current.status === 'lobby' &&
        !this.optedOutRooms.has(targetRoomId) &&
        current.players.length < MAX_PLAYERS
      ) {
        return joinLobby(current, this.runtime.me, now, false)
      }
      return current
    })
  }

  async dispatch(command: HkTycoonCommand): Promise<void> {
    if (command.type === 'switch-room') {
      this.switchRoom(command.roomId)
      return
    }
    if (command.type === 'retry-sync') {
      this.attachRoom(this.activeRoomId)
      return
    }
    if (command.type === 'leave') {
      this.optedOutRooms.add(this.activeRoomId)
    } else if (command.type === 'join' || command.type === 'reclaim-room') {
      this.optedOutRooms.delete(this.activeRoomId)
    }
    const targetRoomId = this.activeRoomId
    await this.apply(targetRoomId, (current, now) => {
      const hostPresent = current
        ? isTeammateInTycoon(this.runtime.teammates.get(), current.hostUid, this.runtime.me.uid)
        : false
      const lobbyNext = applyLobbyCommand(current, command, this.runtime, now, hostPresent)
      if (lobbyNext !== undefined) return lobbyNext
      if (!current) return current
      return applyTurnCommand(current, command, this.runtime.me.uid, now)
    })
  }

  private switchRoom(roomId: string): void {
    if (this.disposed || roomId === this.activeRoomId) return
    if (!(ROOM_IDS as readonly string[]).includes(roomId)) return
    this.activeRoomId = roomId
    this.room = tycoonRoom(
      roomId === HK_TYCOON_DEFAULT_ROOM_ID ? this.runtime.room : this.runtime.rooms.open(roomId),
    )
    this.state = null
    this.autoJoinAttemptedForRoom = null
    this.syncError = null
    this.clearBotTimer()
    this.emitSyncSnapshot()
    this.attachRoom(roomId)
  }

  private attachRoom(roomId: string): void {
    this.unsubscribeRoom?.()
    this.unsubscribeRoom = null
    this.syncError = null
    this.emitRooms()
    this.unsubscribeRoom = this.room.subscribe(
      (next) => {
        if (this.disposed || this.activeRoomId !== roomId) return
        this.syncError = null
        this.state = next
        this.directory.set(roomId, next)
        this.emitSyncSnapshot()
        if (next === null) {
          this.autoJoinAttemptedForRoom = roomId
          void this.ensureLobby()
          return
        }
        this.maybeAutoJoinLobby(roomId, next)
        this.scheduleBotStep(next)
      },
      (error) => {
        if (this.disposed || this.activeRoomId !== roomId) return
        this.syncError = error.message
        this.emitRooms()
        this.runtime.actions.toast(error.message, { tone: 'error' })
      },
    )
  }

  private maybeAutoJoinLobby(roomId: string, state: GameState): void {
    if (state.status !== 'lobby') return
    if (this.optedOutRooms.has(roomId)) return
    if (this.autoJoinAttemptedForRoom === roomId) return
    if (state.players.some((player) => player.uid === this.runtime.me.uid)) return
    if (state.players.length >= MAX_PLAYERS) return
    this.autoJoinAttemptedForRoom = roomId
    void this.ensureLobby()
  }

  private emitSyncSnapshot(): void {
    this.runtime.channel.emit('state:changed', this.state)
    this.emitRooms()
  }

  private emitRooms(): void {
    this.runtime.channel.emit('rooms:changed', {
      activeRoomId: this.activeRoomId,
      slots: buildRoomSummaries(this.directory, this.runtime.me.uid),
      error: this.syncError,
    })
  }

  private scheduleBotStep(state: GameState): void {
    this.clearBotTimer()
    if (this.disposed || state.status !== 'playing') return
    if (!isBotDriverFor(state, this.runtime.me.uid, this.runtime.teammates.get())) return
    const botTradeRecipient = state.pendingTrade
      ? state.players.find((player) => player.uid === state.pendingTrade?.toUid && player.isBot)
      : null
    const current = activePlayerOf(state)
    const shouldAct = Boolean(botTradeRecipient || (current && current.isBot && !current.bankrupt))
    if (!shouldAct) return
    const expectedRevision = state.revision
    const targetRoomId = this.activeRoomId
    this.botTimer = setTimeout(() => {
      this.botTimer = null
      if (this.disposed || this.activeRoomId !== targetRoomId) return
      void this.apply(targetRoomId, (latest, now) => {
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

  private apply(
    targetRoomId: string,
    change: (current: GameState | null, now: number) => GameState | null,
  ): Promise<void> {
    const run = async (): Promise<void> => {
      if (this.disposed || this.activeRoomId !== targetRoomId) return
      try {
        await this.room.transact((current, turn) => change(current, turn.now))
      } catch (error) {
        if (this.disposed || this.activeRoomId !== targetRoomId) return
        const message = error instanceof Error ? error.message : 'Sync failed.'
        this.syncError = message
        this.emitRooms()
        this.runtime.actions.toast(message, { tone: 'error' })
      }
    }
    this.queue = this.queue.then(run, run)
    return this.queue
  }
}

export { HkTycoonSession, isBotDriverFor, isTeammateInTycoon }
