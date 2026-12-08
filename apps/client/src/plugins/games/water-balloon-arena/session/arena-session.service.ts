import type { Dispose, GameRoom } from '@/kernel/sdk.ts'
import {
  readFrame,
  readInput,
  readRoom,
  type ArenaFrame,
  type Input,
  type RoomState,
  type Signal,
} from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import { advance, createFrame } from '@/plugins/games/water-balloon-arena/model/arena.reducer.ts'
import { FRAME_MS } from '@/plugins/games/water-balloon-arena/model/constants.ts'
import { InputBuffer } from './input.helper.ts'
import { createIdentity, localSdp, newPeer, seal, sharedKey, unseal } from './peer.helper.ts'
import {
  changeRoom,
  type RoomAction,
} from '@/plugins/games/water-balloon-arena/model/room.reducer.ts'

interface SessionView {
  room: RoomState | null
  frame: ArenaFrame | null
  loading: boolean
  busy: boolean
  error: string
  connectionError: boolean
}

interface Peer {
  connection: RTCPeerConnection
  channel?: RTCDataChannel
  key?: CryptoKey
  answered: boolean
}

type UserAction = 'join' | 'start' | 'leave' | 'reopen' | 'cancel'

const initialView: SessionView = {
  room: null,
  frame: null,
  loading: true,
  busy: false,
  error: '',
  connectionError: false,
}

class ArenaSession {
  private readonly stop: Dispose
  private view = initialView
  private disposed = false
  private startPending = false
  private identity: Awaited<ReturnType<typeof createIdentity>> | null = null
  private readonly peers = new Map<string, Peer>()
  private readonly input = new InputBuffer()
  private readonly disconnected = new Set<string>()
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(
    private readonly room: GameRoom<unknown>,
    private readonly uid: string,
    private readonly receive: (view: SessionView) => void,
  ) {
    this.stop = room.subscribe(
      (value) => {
        try {
          this.sync(readRoom(value))
        } catch (error) {
          this.fail(error)
        }
      },
      (error) => this.fail(error),
    )
  }

  private update(patch: Partial<SessionView>) {
    if (this.disposed) return
    this.view = { ...this.view, ...patch }
    this.receive(this.view)
  }

  private fail(error: unknown, connectionError = false) {
    this.update({
      loading: false,
      error: connectionError
        ? 'Could not connect to the other players. Check your connection and try again.'
        : error instanceof Error
          ? error.message
          : 'The arena could not be updated.',
      connectionError,
    })
  }

  private write(action: RoomAction) {
    return this.room.transact((current, turn) =>
      changeRoom(readRoom(current), action, {
        uid: turn.player.uid,
        displayName: turn.player.displayName,
        now: Math.round(turn.now),
      }),
    )
  }

  async act(kind: UserAction): Promise<boolean> {
    if (this.view.busy || this.disposed) return false
    const round = this.view.room?.round ?? 0
    this.update({ busy: true, error: '' })
    try {
      if (kind === 'start') {
        this.identity = await createIdentity()
        if (this.disposed) return false
        await this.write({ kind: 'prepare', round, publicKey: this.identity.publicKey })
      } else {
        await this.write(kind === 'join' ? { kind } : { kind, round })
      }
      return true
    } catch (error) {
      this.fail(error)
      return false
    } finally {
      this.update({ busy: false })
    }
  }

  send(input: Input) {
    const room = this.view.room
    if (room?.phase !== 'playing' || this.view.frame?.result) return
    if (room.hostUid === this.uid) this.input.record(this.uid, input)
    else if (room.hostUid) {
      const channel = this.peers.get(room.hostUid)?.channel
      if (channel?.readyState === 'open') channel.send(JSON.stringify(input))
    }
  }

  private sync(room: RoomState | null) {
    const changed = room?.round !== this.view.room?.round
    const seated = room?.players.some(({ uid }) => uid === this.uid) ?? false
    const idle = room?.phase === 'waiting' || room?.phase === 'finished'
    if (changed || !seated || idle) this.resetNetwork()
    this.update({
      room,
      loading: false,
      ...(changed ? { frame: null, connectionError: false, error: '' } : {}),
    })
    if (!room?.hostUid || !seated) return
    if (room.phase === 'connecting' && this.uid === room.hostUid) this.hostConnect(room)
    else if (room.phase === 'connecting') this.guestConnect(room, room.hostUid)
    else if (room.phase === 'playing') this.syncPlaying(room)
  }

  private hostConnect(room: RoomState) {
    const identity = this.identity
    if (!identity || identity.publicKey !== room.publicKey) {
      this.fail(null, true)
      return
    }
    for (const signal of room.signals) {
      if (this.peers.has(signal.uid)) continue
      this.answer(room, signal, identity.secret).catch(() => this.peerFailed(room.round))
    }
  }

  private guestConnect(room: RoomState, hostUid: string) {
    const peer = this.peers.get(hostUid)
    const signal = room.signals.find(({ uid }) => uid === this.uid)
    const failed = () => this.peerFailed(room.round)
    if (!peer && signal) {
      this.fail(null, true)
    } else if (!peer && room.publicKey) {
      this.offer(room.round, hostUid, room.publicKey).catch(failed)
    } else if (peer?.key && signal?.answer && !peer.answered) {
      peer.answered = true
      this.accept(peer, signal.answer, peer.key).catch(failed)
    }
  }

  private syncPlaying(room: RoomState) {
    if (!this.peers.size) this.fail(null, true)
    else if (this.uid === room.hostUid && !this.timer && !this.view.frame?.result) this.run(room)
  }

  private isCurrent(round: number, phase: RoomState['phase']) {
    return !this.disposed && this.view.room?.round === round && this.view.room.phase === phase
  }

  private peerFailed(round: number) {
    if (this.isCurrent(round, 'connecting')) this.fail(null, true)
  }

  private createPeer(remoteUid: string, round: number): Peer {
    const connection = newPeer()
    const peer: Peer = { connection, answered: false }
    this.peers.set(remoteUid, peer)
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'failed') this.peerClosed(remoteUid, round)
    }
    return peer
  }

  private setChannel(remoteUid: string, round: number, peer: Peer, channel: RTCDataChannel) {
    if (this.disposed || this.peers.get(remoteUid) !== peer || channel.label !== 'arena') {
      channel.close()
      return
    }
    peer.channel = channel
    channel.onopen = () => this.startIfReady(round)
    channel.onclose = () => this.peerClosed(remoteUid, round)
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      const room = this.view.room
      if (
        !room ||
        room.round !== round ||
        (room.phase !== 'playing' && room.phase !== 'connecting')
      )
        return
      if (room.hostUid === this.uid) {
        const input = readInput(data)
        if (input && room.phase === 'playing') this.input.record(remoteUid, input)
      } else {
        const frame = readFrame(data)
        if (frame) this.update({ frame })
      }
    }
    if (channel.readyState === 'open') this.startIfReady(round)
  }

  private peerClosed(remoteUid: string, round: number) {
    if (!this.isCurrent(round, 'playing')) {
      this.peerFailed(round)
      return
    }
    if (this.view.room?.hostUid === this.uid) {
      this.disconnected.add(remoteUid)
    } else if (!this.view.frame?.result) {
      this.fail(null, true)
    }
  }

  private async offer(round: number, hostUid: string, publicKey: string) {
    const peer = this.createPeer(hostUid, round)
    this.setChannel(hostUid, round, peer, peer.connection.createDataChannel('arena'))
    const identity = await createIdentity()
    peer.key = await sharedKey(identity.secret, publicKey)
    const offer = await seal(await localSdp(peer.connection, 'offer'), peer.key)
    if (this.isCurrent(round, 'connecting')) {
      await this.write({ kind: 'offer', round, publicKey: identity.publicKey, offer })
    }
  }

  private async answer(room: RoomState, signal: Signal, secret: CryptoKey) {
    const peer = this.createPeer(signal.uid, room.round)
    peer.connection.ondatachannel = ({ channel }) =>
      this.setChannel(signal.uid, room.round, peer, channel)
    const key = await sharedKey(secret, signal.publicKey)
    const sdp = await unseal(signal.offer, key)
    await peer.connection.setRemoteDescription({ type: 'offer', sdp })
    const answer = await seal(await localSdp(peer.connection, 'answer'), key)
    if (this.isCurrent(room.round, 'connecting')) {
      await this.write({ kind: 'answer', round: room.round, guest: signal.uid, answer })
    }
  }

  private async accept(peer: Peer, answer: string, key: CryptoKey) {
    await peer.connection.setRemoteDescription({ type: 'answer', sdp: await unseal(answer, key) })
  }

  private startIfReady(round: number) {
    const room = this.view.room
    if (
      !room ||
      room.hostUid !== this.uid ||
      !this.isCurrent(round, 'connecting') ||
      this.startPending
    )
      return
    if (
      !room.players.every(
        ({ uid }) => uid === this.uid || this.peers.get(uid)?.channel?.readyState === 'open',
      )
    )
      return
    this.startPending = true
    void this.write({ kind: 'play', round }).catch(() => this.peerFailed(round))
  }

  private run(room: RoomState) {
    const start = performance.now()
    let frame = createFrame(room.players)
    const tick = () => {
      const current = this.view.room
      if (!current || current.round !== room.round || current.phase !== 'playing') return
      const elapsed = Math.round(performance.now() - start)
      for (const { uid } of frame.players) {
        if (!current.players.some((seat) => seat.uid === uid)) this.disconnected.add(uid)
      }
      frame = advance(frame, elapsed, this.input.consume(frame.players, elapsed), this.disconnected)
      this.update({ frame })
      const packet = JSON.stringify(frame)
      for (const { channel } of this.peers.values()) {
        if (channel?.readyState === 'open' && (channel.bufferedAmount < 8192 || frame.result))
          channel.send(packet)
      }
      if (frame.result) {
        if (this.timer) clearInterval(this.timer)
        this.timer = null
        void this.write({
          kind: 'finish',
          round: room.round,
          winner: frame.result.winner,
          disconnected: [...this.disconnected],
        }).catch((error: unknown) => this.fail(error))
      }
    }
    this.timer = setInterval(tick, FRAME_MS)
    tick()
  }

  private resetNetwork() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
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
    this.input.clear()
    this.disconnected.clear()
    this.startPending = false
  }

  dispose() {
    this.disposed = true
    this.stop()
    this.resetNetwork()
    this.identity = null
  }
}

export { ArenaSession, initialView }
export type { SessionView, UserAction }
