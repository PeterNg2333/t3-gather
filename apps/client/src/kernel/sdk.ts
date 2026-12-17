import { GameRuntimeService } from '@/kernel/host/game-runtime.service.ts'
import { PluginHost } from '@/kernel/host/plugin.host.ts'
import { TeamDirectory } from '@/kernel/host/team.directory.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import { readableOf } from '@/shared/helpers/index.ts'
import type { KernelEvents, Readable } from '@/shared/types.ts'
import { EventBus } from './event-bus.ts'
import type { FeaturePlugin, GamePlugin, GameSync, NoChannel, SkinPlugin } from './types.ts'

interface KernelInstance {
  events: EventBus<KernelEvents>
  host: PluginHost
  team: TeamDirectory
  games: GameRuntimeService
  session: Readable<SessionPort | null>
  dispose(): void
}

interface KernelOptions {
  initialSkinId?: string | null
  session?: Readable<SessionPort | null>
  now?: () => number
}

const createEventBus = <TEvents>(): EventBus<TEvents> => new EventBus<TEvents>()

const defineFeature = (plugin: FeaturePlugin): FeaturePlugin => plugin

const defineGame = <TChannel = NoChannel, TSync extends GameSync = undefined>(
  game: GamePlugin<TChannel, TSync>,
): GamePlugin<TChannel, TSync> => game

const defineSkin = (skin: SkinPlugin): SkinPlugin => skin

const createKernel = ({
  initialSkinId,
  session = readableOf<SessionPort | null>(null),
  now,
}: KernelOptions): KernelInstance => {
  const events = new EventBus<KernelEvents>()
  const team = new TeamDirectory(session)
  const host = new PluginHost({ events, initialSkinId, session, team, now })
  const games = new GameRuntimeService({ host, events, session, team })
  let t3Active = false
  const publishT3Activity = () => {
    const current = session.get()
    if (current) {
      void current.presence
        .setT3Activity(t3Active)
        .catch((error) => console.warn('T3 activity presence failed', error))
    }
  }
  const stopT3Activity = events.on('t3:activity', ({ active }) => {
    t3Active = active
    publishT3Activity()
  })
  const stopT3Session = session.subscribe(publishT3Activity)
  publishT3Activity()
  return {
    events,
    host,
    team,
    games,
    session,
    dispose: () => {
      stopT3Activity()
      stopT3Session()
      games.dispose()
      host.dispose()
      team.dispose()
      events.clear()
    },
  }
}

export { EventBus, PluginHost, createEventBus, createKernel, defineFeature, defineGame, defineSkin }
export { DELETE_FIELD, SERVER_TIME } from '@/kernel/ports/data.port.ts'
export { AssetLibraryService } from '@/kernel/host/asset-library.service.ts'
export { migrateLegacyAppearance } from '@/kernel/host/appearance-migration.service.ts'
export { readableOf } from '@/shared/helpers/index.ts'
export { contentKey } from '@/kernel/host/content-key.helper.ts'
export type { ContentKeyParts } from '@/kernel/host/content-key.helper.ts'
export { isPartKey, toPartKey } from '@/shared/data/part-key.dto.ts'
export { isTokenId, toTokenId } from '@/shared/data/token-id.dto.ts'
export type { KernelInstance, KernelOptions }
export type * from '@/shared/assets/manifest.dto.ts'
export type * from '@/shared/data/conversation.dto.ts'
export type * from '@/shared/data/game.dto.ts'
export type * from '@/shared/data/member.dto.ts'
export type * from '@/shared/data/office.dto.ts'
export type * from '@/shared/data/presence.dto.ts'
export type * from '@/shared/lobby/theme.dto.ts'
export type { AvatarArt } from '@/shared/lobby/avatar-art.dto.ts'
export type * from '@/shared/lobby/layout.dto.ts'
export type * from '@/shared/types.ts'
export type * from '@/kernel/ports/auth.port.ts'
export type * from '@/kernel/ports/assets.port.ts'
export type * from '@/kernel/ports/content.port.ts'
export type * from '@/kernel/ports/data.port.ts'
export type * from '@/kernel/ports/feed.port.ts'
export type * from '@/kernel/ports/office.port.ts'
export type * from '@/kernel/ports/presence.port.ts'
export type * from '@/kernel/ports/live.port.ts'
export type * from '@/kernel/ports/peer.port.ts'
export type * from '@/kernel/ports/relay.port.ts'
export type * from '@/kernel/ports/room.port.ts'
export type * from '@/kernel/ports/tokens.port.ts'
export type * from '@/shared/data/part-key.dto.ts'
export type * from '@/shared/data/token-id.dto.ts'
export type * from '@/kernel/ports/session.port.ts'
export type * from './types.ts'
