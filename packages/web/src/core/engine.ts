import type { ComponentType } from 'preact'
import { createRoomService } from './rooms'
import type { RoomStore } from './rooms'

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
  roomStore: RoomStore
  player: string
}) => {
  return {
    cabins: createRegistry(options.cabins),
    games: createRegistry(options.games),
    rooms: createRoomService(options.roomStore, options.player),
  }
}

type GatherEngine = ReturnType<typeof createGatherEngine>

export { createGatherEngine }
export type { CabinPlugin, GamePlugin }
