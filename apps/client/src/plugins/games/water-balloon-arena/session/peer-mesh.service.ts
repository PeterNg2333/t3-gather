import type { Signal } from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import { createIdentity, localSdp, newPeer, seal, sharedKey, unseal } from './peer.helper.ts'

const MAX_BUFFERED_BYTES = 8192

interface Peer {
  connection: RTCPeerConnection
  channel?: RTCDataChannel
  key?: CryptoKey
  answered: boolean
}

interface MeshEvents {
  opened(round: number): void
  closed(remoteUid: string, round: number): void
  message(remoteUid: string, round: number, data: unknown): void
}

class PeerMesh {
  private readonly peers = new Map<string, Peer>()

  constructor(private readonly events: MeshEvents) {}

  get size() {
    return this.peers.size
  }

  has(remoteUid: string) {
    return this.peers.has(remoteUid)
  }

  isOpen(remoteUid: string) {
    return this.peers.get(remoteUid)?.channel?.readyState === 'open'
  }

  send(remoteUid: string, packet: string) {
    const channel = this.peers.get(remoteUid)?.channel
    if (channel?.readyState === 'open') channel.send(packet)
  }

  broadcast(packet: string, final: boolean) {
    for (const { channel } of this.peers.values()) {
      const ready = channel?.readyState === 'open'
      if (ready && (final || channel.bufferedAmount < MAX_BUFFERED_BYTES)) channel.send(packet)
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
  }

  private createPeer(remoteUid: string, round: number): Peer {
    const connection = newPeer()
    const peer: Peer = { connection, answered: false }
    this.peers.set(remoteUid, peer)
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'failed') this.events.closed(remoteUid, round)
    }
    return peer
  }

  private setChannel(remoteUid: string, round: number, peer: Peer, channel: RTCDataChannel) {
    if (this.peers.get(remoteUid) !== peer || channel.label !== 'arena') {
      channel.close()
      return
    }
    peer.channel = channel
    channel.onopen = () => this.events.opened(round)
    channel.onclose = () => this.events.closed(remoteUid, round)
    channel.onmessage = ({ data }: MessageEvent<unknown>) =>
      this.events.message(remoteUid, round, data)
    if (channel.readyState === 'open') this.events.opened(round)
  }
}

export { PeerMesh }
