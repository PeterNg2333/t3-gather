import type { ReceiveRelay, RelayChannel } from '@/kernel/ports/relay.port.ts'

const createRelayHub = () => {
  const nodes = new Map<string, string>()
  const inboxes = new Map<string, Set<ReceiveRelay>>()
  const inboxOf = (channel: string, uid: string) => {
    const key = `${channel}/${uid}`
    const inbox = inboxes.get(key) ?? new Set<ReceiveRelay>()
    inboxes.set(key, inbox)
    return inbox
  }
  const notify = (channel: string, to: string, from: string, message: string | null) => {
    for (const receive of [...inboxOf(channel, to)]) receive(from, message)
  }
  const removeNode = (channel: string, to: string, from: string) => {
    if (nodes.delete(`${channel}/${to}/${from}`)) notify(channel, to, from, null)
  }
  const open = (channel: string, me: string): RelayChannel => ({
    send: (to, message) => {
      const key = `${channel}/${to}/${me}`
      if (nodes.get(key) === message) return
      nodes.set(key, message)
      notify(channel, to, me, message)
    },
    watch: (receive) => {
      const inbox = inboxOf(channel, me)
      inbox.add(receive)
      const prefix = `${channel}/${me}/`
      for (const [key, message] of [...nodes]) {
        if (key.startsWith(prefix)) receive(key.slice(prefix.length), message)
      }
      return () => inbox.delete(receive)
    },
    close: async () => {
      inboxOf(channel, me).clear()
      for (const key of [...nodes.keys()]) {
        const [nodeChannel, to, from] = key.split('/')
        if (nodeChannel !== channel || !to || !from) continue
        if (from === me) removeNode(channel, to, from)
        else if (to === me) nodes.delete(key)
      }
    },
  })
  const messages = (channel: string) =>
    [...nodes].filter(([key]) => key.startsWith(`${channel}/`)).map(([, message]) => message)
  return { open, nodes, messages }
}

type ChannelState = 'connecting' | 'open' | 'closing' | 'closed'

class FakeChannel {
  readyState: ChannelState = 'connecting'
  bufferedAmount = 0
  remote: FakeChannel | null = null
  onopen: (() => void) | null = null
  onclose: (() => void) | null = null
  onmessage: ((event: { data: unknown }) => void) | null = null
  readonly sent: string[] = []

  constructor(readonly label: string) {}

  open() {
    this.readyState = 'open'
    this.onopen?.()
  }

  send(data: string) {
    if (this.readyState !== 'open') throw new Error('Channel is not open.')
    this.sent.push(data)
    this.remote?.onmessage?.({ data })
  }

  close() {
    if (this.readyState === 'closed') return
    this.readyState = 'closed'
    this.onclose?.()
    const remote = this.remote
    this.remote = null
    if (remote) remote.close()
  }
}

const rtcRegistry = new Map<string, FakeConnection>()
let rtcCounter = 0

class FakeConnection {
  readonly id = `fake-connection-${(rtcCounter += 1)}`
  iceGatheringState: RTCIceGatheringState = 'complete'
  signalingState: RTCSignalingState = 'stable'
  connectionState: RTCPeerConnectionState = 'new'
  localDescription: { type: string; sdp: string } | null = null
  onconnectionstatechange: (() => void) | null = null
  ondatachannel: ((event: { channel: FakeChannel }) => void) | null = null
  channel: FakeChannel | null = null
  private remoteId: string | null = null

  constructor(readonly config: RTCConfiguration) {
    rtcRegistry.set(this.id, this)
  }

  createDataChannel(label: string) {
    this.channel = new FakeChannel(label)
    return this.channel
  }

  async createOffer() {
    return { type: 'offer', sdp: this.id }
  }

  async createAnswer() {
    return { type: 'answer', sdp: this.id }
  }

  async setLocalDescription(description: { type: string; sdp: string }) {
    this.localDescription = description
  }

  async setRemoteDescription(description: { type: string; sdp: string }) {
    this.remoteId = description.sdp
    if (description.type === 'answer') this.link()
  }

  addEventListener() {}

  removeEventListener() {}

  fail() {
    this.connectionState = 'failed'
    this.onconnectionstatechange?.()
  }

  close() {
    this.signalingState = 'closed'
    this.channel?.close()
  }

  private link() {
    const answerer = this.remoteId ? rtcRegistry.get(this.remoteId) : undefined
    const local = this.channel
    if (!answerer || !local) return
    const remote = new FakeChannel(local.label)
    local.remote = remote
    remote.remote = local
    answerer.channel = remote
    answerer.ondatachannel?.({ channel: remote })
    local.open()
    remote.open()
  }
}

const fakeConnect = (config: RTCConfiguration) =>
  new FakeConnection(config) as unknown as RTCPeerConnection

const connectionOf = (connection: RTCPeerConnection) => connection as unknown as FakeConnection

export { connectionOf, createRelayHub, fakeConnect }
