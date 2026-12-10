import { PEER_CONFIG } from '@/kernel/constants.ts'
import type {
  PeerLink,
  PeerOptions,
  PeerRole,
  PeerSession,
  ReceiveLink,
  ReceivePacket,
} from '@/kernel/ports/peer.port.ts'
import type { RelayChannel } from '@/kernel/ports/relay.port.ts'
import type { Dispose, Uid } from '@/shared/types.ts'
import { createIdentity, seal, sharedKey, unseal, type PeerIdentity } from './peer-crypto.helper.ts'
import { localSdp, readSignal, releaseConnection, type PeerSignal } from './peer-rtc.helper.ts'
import { RelayLinks } from './relay-link.service.ts'

type ConnectPeer = (config: RTCConfiguration) => RTCPeerConnection

interface PeerTransports {
  signal: RelayChannel
  data: RelayChannel
  ice: RTCConfiguration
  connect: ConnectPeer
}

interface RtcLink {
  connection: RTCPeerConnection
  channel?: RTCDataChannel
  key: CryptoKey | null
  remoteKey: string
  answered: boolean
}

const CLOSED_LINK: PeerLink = { open: false, via: null }

const trySend = (channel: RTCDataChannel, packet: string) => {
  try {
    channel.send(packet)
    return true
  } catch {
    return false
  }
}

class KernelPeerSession implements PeerSession {
  readonly role: PeerRole
  readonly remotes: readonly Uid[]
  private readonly rtc = new Map<Uid, RtcLink>()
  private readonly states = new Map<Uid, PeerLink>()
  private readonly attempts = new Map<Uid, string>()
  private readonly receivers = new Set<ReceivePacket>()
  private readonly linkWatchers = new Set<ReceiveLink>()
  private readonly relay: RelayLinks
  private readonly identity: Promise<PeerIdentity>
  private readonly stopSignals: Dispose
  private closed = false
  private started = false

  constructor(
    me: Uid,
    options: PeerOptions,
    private readonly transports: PeerTransports,
  ) {
    this.role = me === options.host ? 'host' : 'guest'
    this.remotes =
      this.role === 'host' ? options.members.filter((uid) => uid !== me) : [options.host]
    this.relay = new RelayLinks(transports.data, {
      opened: (uid) => this.refresh(uid),
      closed: (uid) => this.refresh(uid),
      message: (uid, data) => this.deliver(uid, data),
    })
    this.identity = createIdentity()
    this.stopSignals = transports.signal.watch((from, message) => {
      if (message !== null) this.onSignal(from, message)
    })
    for (const uid of this.remotes) this.relay.connect(uid)
    this.started = true
    for (const uid of this.remotes) this.refresh(uid)
    if (this.role === 'host') this.greet().catch((error: unknown) => this.rtcFailed(null, error))
  }

  send(to: Uid, packet: string): void {
    if (this.closed || !this.remotes.includes(to)) return
    const channel = this.openChannel(to)
    if (!channel || !trySend(channel, packet)) this.relay.send(to, packet, PEER_CONFIG.sendWindow)
  }

  broadcast(packet: string, final: boolean): void {
    if (this.closed) return
    for (const uid of this.remotes) {
      const channel = this.openChannel(uid)
      if (!channel) this.relay.send(uid, packet, PEER_CONFIG.broadcastWindow)
      else if (final || channel.bufferedAmount < PEER_CONFIG.maxBufferedBytes) {
        if (!trySend(channel, packet)) this.relay.send(uid, packet, PEER_CONFIG.broadcastWindow)
      }
    }
  }

  watch(receive: ReceivePacket): Dispose {
    this.receivers.add(receive)
    return () => this.receivers.delete(receive)
  }

  watchLinks(receive: ReceiveLink): Dispose {
    if (this.closed) return () => undefined
    this.linkWatchers.add(receive)
    for (const [uid, link] of [...this.states]) if (link.open) receive(uid, link)
    return () => this.linkWatchers.delete(receive)
  }

  link(uid: Uid): PeerLink {
    return this.closed ? CLOSED_LINK : this.currentLink(uid)
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    this.stopSignals()
    for (const uid of [...this.rtc.keys()]) this.dropRtc(uid)
    this.receivers.clear()
    this.linkWatchers.clear()
    await Promise.all([this.relay.close(), this.transports.signal.close()])
  }

  private async greet() {
    const { publicKey } = await this.identity
    if (this.closed) return
    const hello = JSON.stringify({ v: 1, k: publicKey })
    for (const uid of this.remotes) this.transports.signal.send(uid, hello)
  }

  private onSignal(from: Uid, message: string) {
    const signal = readSignal(message)
    if (this.closed || !signal || !this.remotes.includes(from)) return
    const step = this.role === 'host' ? this.answer(from, signal) : this.offer(from, signal)
    step.catch((error: unknown) => this.rtcFailed(from, error))
  }

  private async answer(from: Uid, signal: PeerSignal) {
    if (!signal.o || this.attempts.get(from) === signal.k) return
    this.attempts.set(from, signal.k)
    this.dropRtc(from)
    const link = this.createLink(from, signal.k)
    const identity = await this.identity
    link.key = await sharedKey(identity.secret, signal.k)
    const sdp = await unseal(signal.o, link.key)
    await link.connection.setRemoteDescription({ type: 'offer', sdp })
    const answer = await seal(await localSdp(link.connection, 'answer'), link.key)
    if (this.closed || this.rtc.get(from) !== link) return
    this.transports.signal.send(from, JSON.stringify({ v: 1, k: identity.publicKey, a: answer }))
  }

  private async offer(from: Uid, signal: PeerSignal) {
    const current = this.rtc.get(from)
    if (current?.remoteKey === signal.k) {
      await this.accept(current, signal)
      return
    }
    if (this.attempts.get(from) === signal.k) return
    this.attempts.set(from, signal.k)
    this.dropRtc(from)
    const link = this.createLink(from, signal.k)
    this.attachChannel(from, link, link.connection.createDataChannel(PEER_CONFIG.dataLabel))
    const identity = await this.identity
    link.key = await sharedKey(identity.secret, signal.k)
    const offer = await seal(await localSdp(link.connection, 'offer'), link.key)
    if (this.closed || this.rtc.get(from) !== link) return
    this.transports.signal.send(from, JSON.stringify({ v: 1, k: identity.publicKey, o: offer }))
  }

  private async accept(link: RtcLink, signal: PeerSignal) {
    if (!signal.a || !link.key || link.answered) return
    link.answered = true
    const sdp = await unseal(signal.a, link.key)
    await link.connection.setRemoteDescription({ type: 'answer', sdp })
  }

  private createLink(uid: Uid, remoteKey: string): RtcLink {
    const connection = this.transports.connect(this.transports.ice)
    const link: RtcLink = { connection, key: null, remoteKey, answered: false }
    this.rtc.set(uid, link)
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'failed' && this.rtc.get(uid) === link) {
        this.rtcFailed(uid, null)
      }
    }
    connection.ondatachannel = ({ channel }) => this.attachChannel(uid, link, channel)
    return link
  }

  private attachChannel(uid: Uid, link: RtcLink, channel: RTCDataChannel) {
    if (this.rtc.get(uid) !== link || channel.label !== PEER_CONFIG.dataLabel) {
      channel.close()
      return
    }
    link.channel = channel
    channel.onopen = () => this.refresh(uid)
    channel.onclose = () => this.refresh(uid)
    channel.onmessage = ({ data }: MessageEvent<unknown>) => this.deliver(uid, data)
    this.refresh(uid)
  }

  private rtcFailed(uid: Uid | null, error: unknown) {
    if (error) console.warn('Direct peer connection failed. The relay keeps the session.', error)
    if (uid === null || this.closed) return
    this.dropRtc(uid)
    this.refresh(uid)
  }

  private dropRtc(uid: Uid) {
    const link = this.rtc.get(uid)
    if (!link) return
    this.rtc.delete(uid)
    releaseConnection(link.connection, link.channel)
  }

  private openChannel(uid: Uid) {
    const channel = this.rtc.get(uid)?.channel
    return channel?.readyState === 'open' ? channel : null
  }

  private currentLink(uid: Uid): PeerLink {
    if (this.openChannel(uid)) return { open: true, via: 'rtc' }
    return this.relay.isOpen(uid) ? { open: true, via: 'relay' } : CLOSED_LINK
  }

  private refresh(uid: Uid) {
    if (!this.started || this.closed || !this.remotes.includes(uid)) return
    const next = this.currentLink(uid)
    const previous = this.states.get(uid) ?? CLOSED_LINK
    if (previous.open === next.open && previous.via === next.via) return
    this.states.set(uid, next)
    for (const watcher of [...this.linkWatchers]) watcher(uid, next)
  }

  private deliver(uid: Uid, data: unknown) {
    if (!this.started || this.closed || !this.remotes.includes(uid)) return
    for (const receive of [...this.receivers]) receive(uid, data)
  }
}

const validPeerOptions = (me: Uid, { host, members }: PeerOptions) =>
  members.length >= 2 &&
  members.length <= PEER_CONFIG.maxMembers &&
  new Set(members).size === members.length &&
  members.includes(host) &&
  members.includes(me)

const openPeerSession = (
  me: Uid,
  options: PeerOptions,
  open: () => PeerTransports,
): PeerSession => {
  if (!validPeerOptions(me, options)) throw new Error('A peer session needs a valid member list.')
  return new KernelPeerSession(me, options, open())
}

export { openPeerSession }
export type { ConnectPeer, PeerTransports }
