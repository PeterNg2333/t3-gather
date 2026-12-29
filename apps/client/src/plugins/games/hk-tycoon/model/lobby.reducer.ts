import { AVATAR_PATTERNS } from '@/shared/constants.ts'
import type { AvatarPattern, AvatarSpec, HexColor, User } from '@/shared/types.ts'
import {
  BOT_PROFILES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  STARTING_CASH_QUICK,
  STARTING_CASH_STANDARD,
} from './constants.ts'
import {
  boardThemeOf,
  type GameSettings,
  type GameState,
  type HomeStyleId,
  type PieceId,
  type PlayerState,
} from './game.dto.ts'
import { deterministicSeed } from './rng.helper.ts'

const DEFAULT_SETTINGS: GameSettings = {
  mode: 'standard',
  hkEventsEnabled: true,
  freeParkingPot: true,
  theme: 'avengers',
}

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/

const isValidPattern = (value: unknown): value is AvatarPattern =>
  typeof value === 'string' && (AVATAR_PATTERNS as readonly string[]).includes(value)

const trimId = (value: string | undefined): string | undefined => {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 && trimmed.length <= 64 ? trimmed : undefined
}

const sanitizeStoredAvatar = (avatar: AvatarSpec | undefined): AvatarSpec => {
  const presetId = trimId(avatar?.presetId) ?? 'default'
  const assetId = trimId(avatar?.assetId)
  const actionAssetId = trimId(avatar?.actionAssetId)
  const mountAssetId = trimId(avatar?.mountAssetId)
  const rawTint = typeof avatar?.tint === 'string' ? avatar.tint.trim() : ''
  const tint: HexColor | undefined = HEX_COLOR_PATTERN.test(rawTint)
    ? (rawTint.toLowerCase() as HexColor)
    : undefined
  const pattern = isValidPattern(avatar?.pattern) ? avatar.pattern : undefined

  return {
    presetId,
    ...(assetId ? { assetId } : {}),
    ...(actionAssetId ? { actionAssetId } : {}),
    ...(mountAssetId ? { mountAssetId } : {}),
    ...(tint ? { tint } : {}),
    ...(pattern ? { pattern } : {}),
  }
}

const sanitizeDisplayName = (displayName: string): string =>
  displayName.trim().slice(0, 64) || 'Player'

const nextColorFor = (players: readonly PlayerState[]): string => {
  const used = new Set(players.map((player) => player.color))
  return PLAYER_COLORS.find((color) => !used.has(color)) ?? PLAYER_COLORS[players.length % 4]
}

const makeHumanPlayer = (
  user: User,
  color: string,
  homeStyle: HomeStyleId = 'stark-tech',
): PlayerState => ({
  uid: user.uid,
  name: sanitizeDisplayName(user.displayName),
  isBot: false,
  color,
  avatar: sanitizeStoredAvatar(user.avatar),
  piece: 'avatar',
  homeStyle,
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
  players: [makeHumanPlayer(host, PLAYER_COLORS[0], 'stark-tech')],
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

const joinLobby = (state: GameState, user: User, now: number, replaceBot = true): GameState => {
  if (state.status !== 'lobby') return state
  if (state.players.some((player) => player.uid === user.uid)) return state
  const defaultHome: HomeStyleId = boardThemeOf(state) === 'avengers' ? 'stark-tech' : 'classic'
  if (state.players.length < MAX_PLAYERS) {
    const added = makeHumanPlayer(user, nextColorFor(state.players), defaultHome)
    return {
      ...state,
      revision: state.revision + 1,
      players: [...state.players, added],
      updatedAt: now,
    }
  }
  if (!replaceBot) return state
  const lastBotIndex = [...state.players].map((p) => p.isBot).lastIndexOf(true)
  if (lastBotIndex < 0) return state
  const withoutBot = state.players.filter((_, index) => index !== lastBotIndex)
  const added = makeHumanPlayer(user, nextColorFor(withoutBot), defaultHome)
  return {
    ...state,
    revision: state.revision + 1,
    players: [...withoutBot, added],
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

const claimLobbyHost = (state: GameState, actorUid: string, now: number): GameState => {
  if (state.status !== 'lobby' || state.hostUid === actorUid) return state
  const actor = state.players.find((player) => player.uid === actorUid && !player.isBot)
  if (!actor) return state
  return {
    ...state,
    hostUid: actorUid,
    revision: state.revision + 1,
    updatedAt: now,
  }
}

const kickLobbyPlayer = (
  state: GameState,
  actorUid: string,
  targetUid: string,
  now: number,
): GameState => {
  if (state.status !== 'lobby' || state.hostUid !== actorUid || targetUid === actorUid) {
    return state
  }
  if (!state.players.some((player) => player.uid === targetUid)) return state
  return {
    ...state,
    revision: state.revision + 1,
    players: state.players.filter((player) => player.uid !== targetUid),
    updatedAt: now,
  }
}

const reclaimAbandonedRoom = (state: GameState, user: User, now: number): GameState => ({
  ...createLobbyGame(user, now),
  revision: state.revision + 1,
  settings: state.settings,
})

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
  const isAvengers = boardThemeOf(state) === 'avengers'
  const bot: PlayerState = {
    uid: profile.uid,
    name: profile.name,
    isBot: true,
    color: nextColorFor(state.players),
    avatar: profile.avatar,
    piece: isAvengers ? profile.avengersPiece : profile.piece,
    homeStyle: isAvengers ? profile.avengersHomeStyle : profile.homeStyle,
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

const resetToLobby = (
  state: GameState,
  actorUid: string,
  now: number,
  allowSeated = false,
): GameState => {
  const isSeatedHuman = state.players.some((p) => p.uid === actorUid && !p.isBot)
  const canReset =
    state.hostUid === actorUid || state.status === 'finished' || (allowSeated && isSeatedHuman)
  if (!canReset) return state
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
    hostUid: allowSeated && isSeatedHuman ? actorUid : state.hostUid,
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
  claimLobbyHost,
  createLobbyGame,
  joinLobby,
  kickLobbyPlayer,
  leaveLobby,
  reclaimAbandonedRoom,
  removeBot,
  resetToLobby,
  sanitizeDisplayName,
  sanitizeStoredAvatar,
  startGame,
  updatePlayerLoadout,
  updateSettings,
}
