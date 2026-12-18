import type { User } from '@/shared/types.ts'
import {
  BOT_PROFILES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  STARTING_CASH_QUICK,
  STARTING_CASH_STANDARD,
} from './constants.ts'
import type { GameSettings, GameState, HomeStyleId, PieceId, PlayerState } from './game.dto.ts'
import { deterministicSeed } from './rng.helper.ts'

const DEFAULT_SETTINGS: GameSettings = {
  mode: 'standard',
  hkEventsEnabled: true,
  freeParkingPot: true,
}

const nextColorFor = (players: readonly PlayerState[]): string => {
  const used = new Set(players.map((player) => player.color))
  return PLAYER_COLORS.find((color) => !used.has(color)) ?? PLAYER_COLORS[players.length % 4]
}

const makeHumanPlayer = (user: User, color: string): PlayerState => ({
  uid: user.uid,
  name: user.displayName.trim() || 'Player',
  isBot: false,
  color,
  avatar: user.avatar,
  piece: 'avatar',
  homeStyle: 'classic',
  cash: STARTING_CASH_STANDARD,
  pos: 0,
  jailTurns: 0,
  jailFreeCards: 0,
  bankrupt: false,
  doublesStreak: 0,
})

const createLobbyGame = (host: User, now: number): GameState => ({
  status: 'lobby',
  hostUid: host.uid,
  revision: 1,
  seed: deterministicSeed(host.uid, now),
  round: 1,
  turnIndex: 0,
  phase: 'roll',
  settings: DEFAULT_SETTINGS,
  players: [makeHumanPlayer(host, PLAYER_COLORS[0])],
  owned: {},
  pot: 0,
  weather: 'clear',
  weatherRoundsLeft: 0,
  lastRoll: null,
  activeCard: null,
  pendingTrade: null,
  winnerUid: null,
  updatedAt: now,
})

const joinLobby = (state: GameState, user: User, now: number): GameState => {
  if (state.status !== 'lobby') return state
  if (state.players.some((player) => player.uid === user.uid)) return state
  if (state.players.length >= MAX_PLAYERS) return state
  const added = makeHumanPlayer(user, nextColorFor(state.players))
  return {
    ...state,
    revision: state.revision + 1,
    players: [...state.players, added],
    updatedAt: now,
  }
}

const leaveLobby = (state: GameState, uid: string, now: number): GameState | null => {
  if (state.status !== 'lobby') return state
  const remaining = state.players.filter((player) => player.uid !== uid)
  const nextHuman = remaining.find((player) => !player.isBot)
  if (!nextHuman) return null
  return {
    ...state,
    hostUid: state.hostUid === uid ? nextHuman.uid : state.hostUid,
    revision: state.revision + 1,
    players: remaining,
    updatedAt: now,
  }
}

const updatePlayerLoadout = (
  state: GameState,
  uid: string,
  patch: { readonly piece?: PieceId; readonly homeStyle?: HomeStyleId },
  now: number,
): GameState => {
  if (state.status !== 'lobby') return state
  let changed = false
  const players = state.players.map((player) => {
    if (player.uid !== uid) return player
    const nextPiece = patch.piece ?? player.piece
    const nextHome = patch.homeStyle ?? player.homeStyle
    if (nextPiece === player.piece && nextHome === player.homeStyle) return player
    changed = true
    return { ...player, piece: nextPiece, homeStyle: nextHome }
  })
  if (!changed) return state
  return { ...state, revision: state.revision + 1, players, updatedAt: now }
}

const updateSettings = (
  state: GameState,
  actorUid: string,
  patch: Partial<GameSettings>,
  now: number,
): GameState => {
  if (state.status !== 'lobby' || state.hostUid !== actorUid) return state
  return {
    ...state,
    revision: state.revision + 1,
    settings: { ...state.settings, ...patch },
    updatedAt: now,
  }
}

const addBot = (state: GameState, actorUid: string, now: number): GameState => {
  if (state.status !== 'lobby' || state.hostUid !== actorUid) return state
  if (state.players.length >= MAX_PLAYERS) return state
  const existingUids = new Set(state.players.map((player) => player.uid))
  const profile = BOT_PROFILES.find((candidate) => !existingUids.has(candidate.uid))
  if (!profile) return state
  const bot: PlayerState = {
    uid: profile.uid,
    name: profile.name,
    isBot: true,
    color: nextColorFor(state.players),
    avatar: profile.avatar,
    piece: profile.piece,
    homeStyle: profile.homeStyle,
    cash: STARTING_CASH_STANDARD,
    pos: 0,
    jailTurns: 0,
    jailFreeCards: 0,
    bankrupt: false,
    doublesStreak: 0,
  }
  return {
    ...state,
    revision: state.revision + 1,
    players: [...state.players, bot],
    updatedAt: now,
  }
}

const removeBot = (state: GameState, actorUid: string, botUid: string, now: number): GameState => {
  if (state.status !== 'lobby' || state.hostUid !== actorUid) return state
  const target = state.players.find((player) => player.uid === botUid && player.isBot)
  if (!target) return state
  return {
    ...state,
    revision: state.revision + 1,
    players: state.players.filter((player) => player.uid !== botUid),
    updatedAt: now,
  }
}

const startGame = (state: GameState, actorUid: string, now: number): GameState => {
  if (state.status !== 'lobby' || state.hostUid !== actorUid) return state
  if (state.players.length < MIN_PLAYERS) return state
  const startingCash =
    state.settings.mode === 'quick' ? STARTING_CASH_QUICK : STARTING_CASH_STANDARD
  const players = state.players.map((player) => ({
    ...player,
    cash: startingCash,
    pos: 0,
    jailTurns: 0,
    jailFreeCards: 0,
    bankrupt: false,
    doublesStreak: 0,
  }))
  return {
    ...state,
    status: 'playing',
    revision: state.revision + 1,
    seed: deterministicSeed(state.hostUid, now),
    round: 1,
    turnIndex: 0,
    phase: 'roll',
    players,
    owned: {},
    pot: 0,
    weather: 'clear',
    weatherRoundsLeft: 0,
    lastRoll: null,
    activeCard: null,
    pendingTrade: null,
    winnerUid: null,
    updatedAt: now,
  }
}

const resetToLobby = (state: GameState, actorUid: string, now: number): GameState => {
  if (state.hostUid !== actorUid && state.status !== 'finished') return state
  const players = state.players.map((player) => ({
    ...player,
    cash: STARTING_CASH_STANDARD,
    pos: 0,
    jailTurns: 0,
    jailFreeCards: 0,
    bankrupt: false,
    doublesStreak: 0,
  }))
  return {
    ...state,
    status: 'lobby',
    revision: state.revision + 1,
    round: 1,
    turnIndex: 0,
    phase: 'roll',
    players,
    owned: {},
    pot: 0,
    weather: 'clear',
    weatherRoundsLeft: 0,
    lastRoll: null,
    activeCard: null,
    pendingTrade: null,
    winnerUid: null,
    updatedAt: now,
  }
}

export {
  DEFAULT_SETTINGS,
  addBot,
  createLobbyGame,
  joinLobby,
  leaveLobby,
  removeBot,
  resetToLobby,
  startGame,
  updatePlayerLoadout,
  updateSettings,
}
