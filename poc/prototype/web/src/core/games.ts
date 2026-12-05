import type { ComponentType } from 'react'

export type Player = { uid: string; name: string }
export type Teammate = Player & { online: boolean; activity: string }
export type GameLocation = { gameId: string; roomId: string; playerId?: string }
export type GameTurn = { player: Player; now: number }

export interface GameRoom<State> {
  subscribe(receive: (state: State | null) => void, fail: (error: Error) => void): () => void
  transact(change: (state: State | null, turn: GameTurn) => State): Promise<void>
}

export interface GameServices {
  player: Player
  now(): number
  openRoom<State>(roomId: string): GameRoom<State>
}

export type GameProps = {
  services: GameServices
  location: GameLocation
  teammates: Teammate[]
  visit(playerId: string): void
  invite(playerId: string): Promise<void>
  chat(playerId: string): void
}

export type GamePlugin = {
  id: string
  name: string
  description: string
  icon: string
  defaultRoomId: string
  visitLabel?: string
  layout?: 'scene'
  View: ComponentType<GameProps>
}

// Each trusted, bundled game registers itself by exporting games/<folder>/plugin.ts.
const modules = import.meta.glob<GamePlugin>('../games/*/plugin.ts', { eager: true, import: 'default' })
export const games = Object.values(modules)
const ids = new Set<string>()
for (const game of games) {
  if (!/^[a-z][a-z0-9-]{0,63}$/.test(game.id) || ids.has(game.id)) {
    throw new Error('Game plugins must have unique lowercase IDs.')
  }
  ids.add(game.id)
}
