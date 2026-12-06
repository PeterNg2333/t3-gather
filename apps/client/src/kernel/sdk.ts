import { PluginHost } from '@/kernel/host/plugin.host.ts'
import type { KernelEvents } from '@/shared/types.ts'
import { EventBus } from './event-bus.ts'
import type { FeaturePlugin, GamePlugin, NoChannel, SkinPlugin } from './types.ts'

interface KernelInstance {
  events: EventBus<KernelEvents>
  host: PluginHost
}

const createEventBus = <TEvents>(): EventBus<TEvents> => new EventBus<TEvents>()

const defineFeature = (plugin: FeaturePlugin): FeaturePlugin => plugin

const defineGame = <TChannel = NoChannel>(game: GamePlugin<TChannel>): GamePlugin<TChannel> => game

const defineSkin = (skin: SkinPlugin): SkinPlugin => skin

const createKernel = ({ initialSkinId }: { initialSkinId: string }): KernelInstance => {
  const events = new EventBus<KernelEvents>()
  const host = new PluginHost({ events, initialSkinId })
  return { events, host }
}

export { EventBus, PluginHost, createEventBus, createKernel, defineFeature, defineGame, defineSkin }
export { SERVER_TIME } from '@/kernel/ports/data.port.ts'
export type { KernelInstance }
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
export type * from './types.ts'
