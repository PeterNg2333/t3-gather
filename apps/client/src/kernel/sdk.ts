import { GameRuntimeService } from '@/kernel/host/game-runtime.service.ts'
import { PluginHost } from '@/kernel/host/plugin.host.ts'
import { TeamDirectory } from '@/kernel/host/team.directory.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import { readableOf } from '@/shared/helpers/index.ts'
import type { KernelEvents, Readable } from '@/shared/types.ts'
import { EventBus } from './event-bus.ts'
import type { FeaturePlugin, GamePlugin, NoChannel, SkinPlugin } from './types.ts'

interface KernelInstance {
  events: EventBus<KernelEvents>
  host: PluginHost
  team: TeamDirectory
  games: GameRuntimeService
  dispose(): void
}

interface KernelOptions {
  initialSkinId: string
  session?: Readable<SessionPort | null>
}

const createEventBus = <TEvents>(): EventBus<TEvents> => new EventBus<TEvents>()

const defineFeature = (plugin: FeaturePlugin): FeaturePlugin => plugin

const defineGame = <TChannel = NoChannel>(game: GamePlugin<TChannel>): GamePlugin<TChannel> => game

const defineSkin = (skin: SkinPlugin): SkinPlugin => skin

const createKernel = ({
  initialSkinId,
  session = readableOf<SessionPort | null>(null),
}: KernelOptions): KernelInstance => {
  const events = new EventBus<KernelEvents>()
  const team = new TeamDirectory(session)
  const host = new PluginHost({ events, initialSkinId, session, team })
  const games = new GameRuntimeService({ host, events, session, team })
  return {
    events,
    host,
    team,
    games,
    dispose: () => {
      games.dispose()
      host.dispose()
      team.dispose()
      events.clear()
    },
  }
}

export { EventBus, PluginHost, createEventBus, createKernel, defineFeature, defineGame, defineSkin }
export { SERVER_TIME } from '@/kernel/ports/data.port.ts'
export { readableOf } from '@/shared/helpers/index.ts'
export type { KernelInstance, KernelOptions }
export type * from '@/shared/assets/manifest.dto.ts'
export type * from '@/shared/data/conversation.dto.ts'
export type * from '@/shared/data/game.dto.ts'
export type * from '@/shared/data/member.dto.ts'
export type * from '@/shared/data/presence.dto.ts'
export type * from '@/shared/lobby/theme.dto.ts'
export type * from '@/shared/types.ts'
export type * from '@/kernel/ports/auth.port.ts'
export type * from '@/kernel/ports/data.port.ts'
export type * from '@/kernel/ports/presence.port.ts'
export type * from '@/kernel/ports/session.port.ts'
export type * from './types.ts'
