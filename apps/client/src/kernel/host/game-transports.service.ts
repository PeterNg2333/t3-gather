import { LIVE_CONFIG, PEER_CONFIG } from '@/kernel/constants.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import type { ActiveGameSession, CreatedGameRuntime, SyncManifest } from '@/kernel/types.ts'
import { kernelIceConfig } from './ice.resolver.ts'
import { openLiveChannel } from './live-channel.service.ts'
import { openPeerSession, type ConnectPeer } from './peer-session.service.ts'
import type { GameResources } from './game-resources.service.ts'

interface GameTransportOptions {
  session: SessionPort
  active: ActiveGameSession
  sync: SyncManifest | undefined
  resources: GameResources
  connectPeer: ConnectPeer
}
const createGameTransports = ({
  session,
  active,
  sync,
  resources,
  connectPeer,
}: GameTransportOptions): Pick<CreatedGameRuntime, 'openPeer' | 'openLive'> => {
  const { gameId, roomId } = active
  return {
    openPeer: (sessionId, peerOptions) => {
      resources.assertOpen()
      const requirement = sync?.peer
      if (!requirement) throw new Error('This game does not declare peer access.')
      if (
        requirement.topology !== 'star' ||
        !Number.isInteger(requirement.maxPeers) ||
        requirement.maxPeers < 2 ||
        requirement.maxPeers > PEER_CONFIG.maxMembers ||
        peerOptions.members.length > requirement.maxPeers
      )
        throw new Error('The peer member list exceeds the declared participant limit.')
      const relay = session.relay
      if (!relay || !PEER_CONFIG.sessionIdPattern.test(sessionId)) return null
      const prefix = `${gameId}~${sessionId}~`
      return resources.own(
        openPeerSession(session.me.uid, peerOptions, () => ({
          signal: relay.open(`${prefix}${PEER_CONFIG.signalSuffix}`),
          data: relay.open(`${prefix}${PEER_CONFIG.relaySuffix}`),
          ice: kernelIceConfig(),
          connect: connectPeer,
        })),
      )
    },
    openLive: (channelId) => {
      resources.assertOpen()
      const specs = sync?.live
      const spec = specs?.find((candidate) => candidate.id === channelId)
      if (!spec) throw new Error('This game does not declare this live channel.')
      if (specs?.filter((candidate) => candidate.id === channelId).length !== 1)
        throw new Error('A live channel ID must be unique in the game manifest.')
      const live = session.live
      if (!live) return null
      const liveRoomId = spec.scope === 'global' ? LIVE_CONFIG.globalRoomId : roomId
      return resources.own(
        openLiveChannel(spec, () => live.open({ gameId, roomId: liveRoomId, channelId: spec.id })),
      )
    },
  }
}

export { createGameTransports }
