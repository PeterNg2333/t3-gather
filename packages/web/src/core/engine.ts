import type { ComponentType } from 'preact'
import type {
  AvatarPreset,
  Direction,
  PeerStatus,
  WorldFacility,
  WorldManifest,
  WorldRoom,
} from '@t3-gather/shared'
import { createLobbyService, createMemoryLobbyStore } from './lobby.ts'
import type { LobbyStore } from './lobby.ts'
import { createRoomService } from './rooms.ts'
import type { RoomStore } from './rooms.ts'

type GamePlugin = {
  id: string
  label: string
  View: ComponentType<{ roomId: string; rooms: ReturnType<typeof createRoomService> }>
}

type CabinPlugin = {
  id: string
  label: string
  View: ComponentType<{ engine: GatherEngine }>
}

type ActorRenderState = {
  id: string
  name: string
  avatar: AvatarPreset
  x: number
  y: number
  facing: Direction
  walkPhase: number
  moving: boolean
  status: PeerStatus
  isSelf: boolean
  isHovered: boolean
  charred: boolean
  knockZ: number
  knockTilt: number
  bubble?: string
}

type WorldRenderer = {
  drawBackdrop: (ctx: CanvasRenderingContext2D, room: WorldRoom, timeSec: number) => void
  drawFacility: (ctx: CanvasRenderingContext2D, facility: WorldFacility, timeSec: number, hovered: boolean) => void
  drawActor: (ctx: CanvasRenderingContext2D, actor: ActorRenderState, timeSec: number) => void
  drawGroundMarker?: (ctx: CanvasRenderingContext2D, x: number, y: number, age: number) => void
  drawShield?: (ctx: CanvasRenderingContext2D, x: number, y: number, age: number) => void
}

type WorldExtension = {
  id: string
  manifest: WorldManifest
  renderer: WorldRenderer
}

const createRegistry = <Plugin extends { id: string }>(plugins: readonly Plugin[]) => {
  const entries = new Map<string, Plugin>()
  for (const plugin of plugins) {
    if (entries.has(plugin.id)) throw new Error(`Duplicate plugin ID: ${plugin.id}`)
    entries.set(plugin.id, plugin)
  }
  return {
    list: () => Array.from(entries.values()),
    get: (id: string) => entries.get(id),
  }
}

const createGatherEngine = (options: {
  cabins: readonly CabinPlugin[]
  games: readonly GamePlugin[]
  worlds?: readonly WorldExtension[]
  roomStore: RoomStore
  lobbyStore?: LobbyStore
  player: string
}) => {
  return {
    player: options.player,
    cabins: createRegistry(options.cabins),
    games: createRegistry(options.games),
    worlds: createRegistry(options.worlds ?? []),
    rooms: createRoomService(options.roomStore, options.player),
    lobby: createLobbyService(options.lobbyStore ?? createMemoryLobbyStore(), options.player),
  }
}

type GatherEngine = ReturnType<typeof createGatherEngine>

export { createGatherEngine }
export type {
  ActorRenderState,
  CabinPlugin,
  GamePlugin,
  GatherEngine,
  WorldExtension,
  WorldRenderer,
}
