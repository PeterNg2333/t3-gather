import type { RelayChannel } from '@/kernel/sdk.ts'
import type { Signal } from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import { createIdentity, localSdp, newPeer, seal, sharedKey, unseal } from './peer.helper.ts'
import { RelayLinks } from './relay-link.service.ts'

const MAX_BUFFERED_BYTES = 8192
const INPUT_WINDOW = 8

type Via = 'rtc' | 'relay'

interface Peer {
  connection: RTCPeerConnection
  channel?: RTCDataChannel
  key?: CryptoKey
  answered: boolean
}

interface MeshEvents {
  opened(remoteUid: string, round: number, via: Via): void
  closed(remoteUid: string, round: number): void
  message(remoteUid: string, round: number, data: unknown): void
}

interface MeshTransports {
  iceServers: readonly RTCIceServer[]
  openRelay(round: number): RelayChannel | null
}

class PeerMesh {
  private readonly peers = new Map<string, Peer>()
  private relay: RelayLinks | null = null

  constructor(
    private readonly events: MeshEvents,
    private readonly transports: MeshTransports,
  ) {}

  get size() {
    return new Set([...this.peers.keys(), ...(this.relay?.remotes() ?? [])]).size
  }

  has(remoteUid: string) {
    return this.peers.has(remoteUid)
  }

  isOpen(remoteUid: string) {
    return this.rtcOpen(remoteUid) || this.relayOpen(remoteUid)
  }

  relayOpen(remoteUid: string) {
    return this.relay?.isOpen(remoteUid) ?? false
  }

  relayTo(remoteUid: string, round: number) {
    this.relay ??= this.startRelay(round)
    this.relay?.connect(remoteUid)
  }

  send(remoteUid: string, packet: string) {
    const channel = this.peers.get(remoteUid)?.channel
    if (channel?.readyState === 'open') channel.send(packet)
    else this.relay?.send(remoteUid, packet, INPUT_WINDOW)
  }

  broadcast(packet: string, final: boolean) {
    const remotes = new Set([...this.peers.keys(), ...(this.relay?.remotes() ?? [])])
    for (const remoteUid of remotes) {
      const channel = this.peers.get(remoteUid)?.channel
      if (channel?.readyState !== 'open') this.relay?.send(remoteUid, packet, 1)
      else if (final || channel.bufferedAmount < MAX_BUFFERED_BYTES) channel.send(packet)
    }
  }

  async offer(hostUid: string, round: number, hostKey: string) {
    const peer = this.createPeer(hostUid, round)
    this.setChannel(hostUid, round, peer, peer.connection.createDataChannel('arena'))
    const identity = await createIdentity()
    peer.key = await sharedKey(identity.secret, hostKey)
    const offer = await seal(await localSdp(peer.connection, 'offer'), peer.key)
    return { publicKey: identity.publicKey, offer }
  }

  async answer(signal: Signal, round: number, secret: CryptoKey) {
    const peer = this.createPeer(signal.uid, round)
    peer.connection.ondatachannel = ({ channel }) =>
      this.setChannel(signal.uid, round, peer, channel)
    const key = await sharedKey(secret, signal.publicKey)
    const sdp = await unseal(signal.offer, key)
    await peer.connection.setRemoteDescription({ type: 'offer', sdp })
    return seal(await localSdp(peer.connection, 'answer'), key)
  }

  async accept(hostUid: string, answer: string) {
    const peer = this.peers.get(hostUid)
    if (!peer?.key || peer.answered) return
    peer.answered = true
    await peer.connection.setRemoteDescription({
      type: 'answer',
      sdp: await unseal(answer, peer.key),
    })
  }

  close() {
    for (const { connection, channel } of this.peers.values()) {
      connection.onconnectionstatechange = null
      connection.ondatachannel = null
      if (channel) {
        channel.onopen = null
        channel.onclose = null
        channel.onmessage = null
        channel.close()
      }
      connection.close()
    }
    this.peers.clear()
    this.relay?.close().catch((error: unknown) => console.warn('Arena relay cleanup failed', error))
    this.relay = null
  }

  private rtcOpen(remoteUid: string) {
    return this.peers.get(remoteUid)?.channel?.readyState === 'open'
  }

  private startRelay(round: number) {
    const channel = this.transports.openRelay(round)
    if (!channel) return null
    return new RelayLinks(channel, {
      opened: (remoteUid) => this.events.opened(remoteUid, round, 'relay'),
      closed: (remoteUid) => {
        if (!this.rtcOpen(remoteUid)) this.events.closed(remoteUid, round)
      },
      message: (remoteUid, data) => this.events.message(remoteUid, round, data),
    })
  }

  private createPeer(remoteUid: string, round: number): Peer {
    const connection = newPeer(this.transports.iceServers)
    const peer: Peer = { connection, answered: false }
    this.peers.set(remoteUid, peer)
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'failed' && !this.relayOpen(remoteUid)) {
        this.events.closed(remoteUid, round)
      }
    }
    return peer
  }

  private setChannel(remoteUid: string, round: number, peer: Peer, channel: RTCDataChannel) {
    if (this.peers.get(remoteUid) !== peer || channel.label !== 'arena') {
      channel.close()
      return
    }
    peer.channel = channel
    channel.onopen = () => this.events.opened(remoteUid, round, 'rtc')
    channel.onclose = () => {
      if (!this.relayOpen(remoteUid)) this.events.closed(remoteUid, round)
    }
    channel.onmessage = ({ data }: MessageEvent<unknown>) =>
      this.events.message(remoteUid, round, data)
    if (channel.readyState === 'open') this.events.opened(remoteUid, round, 'rtc')
  }
}

export { PeerMesh }
export type { MeshTransports, Via }
