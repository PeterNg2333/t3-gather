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
import {
  changeRoom,
  type RoomAction,
} from '@/plugins/games/water-balloon-arena/model/room.reducer.ts'
import { MatchLoop } from './match-loop.service.ts'
import { createIdentity } from './peer.helper.ts'
import { PeerMesh, type MeshTransports } from './peer-mesh.service.ts'

interface SessionView {
  room: RoomState | null
  frame: ArenaFrame | null
  loading: boolean
  busy: boolean
  error: string
  connectionError: boolean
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
  private loop: MatchLoop | null = null
  private readonly disconnected = new Set<string>()
  private readonly mesh: PeerMesh

  constructor(
    private readonly room: GameRoom<unknown>,
    private readonly uid: string,
    private readonly publish: (view: SessionView) => void,
    transports: MeshTransports,
  ) {
    this.mesh = new PeerMesh(
      {
        opened: (_remoteUid, round) => this.startIfReady(round),
        closed: (remoteUid, round) => this.peerClosed(remoteUid, round),
        message: (remoteUid, round, data) => this.receive(remoteUid, round, data),
      },
      transports,
    )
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

  async act(kind: UserAction): Promise<boolean> {
    if (this.view.busy || this.disposed) return false
    const round = this.view.room?.round ?? 0
    this.update({ busy: true, error: '' })
    try {
      return await this.perform(kind, round)
    } catch (error) {
      this.fail(error)
      return false
    } finally {
      this.update({ busy: false })
    }
  }

  send(input: Input) {
    const room = this.view.room
    if (room?.phase !== 'playing' || this.view.frame?.result || !room.hostUid) return
    if (room.hostUid === this.uid) this.loop?.record(this.uid, input)
    else this.mesh.send(room.hostUid, JSON.stringify(input))
  }

  dispose() {
    this.disposed = true
    this.stop()
    this.resetNetwork()
    this.identity = null
  }

  private update(patch: Partial<SessionView>) {
    if (this.disposed) return
    this.view = { ...this.view, ...patch }
    this.publish(this.view)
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

  private async perform(kind: UserAction, round: number) {
    if (kind !== 'start') {
      await this.write(kind === 'join' ? { kind } : { kind, round })
      return true
    }
    this.identity = await createIdentity()
    if (this.disposed) return false
    await this.write({ kind: 'prepare', round, publicKey: this.identity.publicKey })
    return true
  }

  private sync(room: RoomState | null) {
    const changed = room?.round !== this.view.room?.round
    const live = room && this.inMatch(room) ? room : null
    if (changed || !live) this.resetNetwork()
    this.update({
      room,
      loading: false,
      ...(changed ? { frame: null, connectionError: false, error: '' } : {}),
    })
    if (live?.hostUid) this.follow(live, live.hostUid)
  }

  private inMatch(room: RoomState) {
    const seated = room.players.some(({ uid }) => uid === this.uid)
    return seated && (room.phase === 'connecting' || room.phase === 'playing')
  }

  private follow(room: RoomState, hostUid: string) {
    if (room.phase === 'playing') this.syncPlaying(room)
    else if (this.uid === hostUid) this.hostConnect(room)
    else this.guestConnect(room, hostUid)
  }

  private hostConnect(room: RoomState) {
    for (const { uid } of room.players.filter((seat) => seat.uid !== this.uid)) {
      this.mesh.relayTo(uid, room.round)
    }
    const identity = this.identity
    if (!identity || identity.publicKey !== room.publicKey) {
      this.fail(null, true)
      return
    }
    for (const signal of room.signals.filter(({ uid }) => !this.mesh.has(uid))) {
      this.answer(signal, room.round, identity.secret).catch(() => this.peerFailed(room.round))
    }
    this.startIfReady(room.round)
  }

  private guestConnect(room: RoomState, hostUid: string) {
    this.mesh.relayTo(hostUid, room.round)
    const known = this.mesh.has(hostUid)
    const signal = room.signals.find(({ uid }) => uid === this.uid)
    const failed = () => this.peerFailed(room.round)
    if (!known && signal) this.fail(null, true)
    else if (!known && room.publicKey) this.offer(room.round, hostUid, room.publicKey).catch(failed)
    else if (signal?.answer) this.mesh.accept(hostUid, signal.answer).catch(failed)
  }

  private syncPlaying(room: RoomState) {
    if (!this.mesh.size) this.fail(null, true)
    else if (this.uid === room.hostUid && !this.loop && !this.view.frame?.result) this.run(room)
  }

  private async offer(round: number, hostUid: string, hostKey: string) {
    const signal = await this.mesh.offer(hostUid, round, hostKey)
    if (this.isCurrent(round, 'connecting')) await this.write({ kind: 'offer', round, ...signal })
  }

  private async answer(signal: Signal, round: number, secret: CryptoKey) {
    const answer = await this.mesh.answer(signal, round, secret)
    if (this.isCurrent(round, 'connecting')) {
      await this.write({ kind: 'answer', round, guest: signal.uid, answer })
    }
  }

  private isCurrent(round: number, phase: RoomState['phase']) {
    return !this.disposed && this.view.room?.round === round && this.view.room.phase === phase
  }

  private peerFailed(round: number) {
    if (this.isCurrent(round, 'connecting')) this.fail(null, true)
  }

  private peerClosed(remoteUid: string, round: number) {
    if (!this.isCurrent(round, 'playing')) this.peerFailed(round)
    else if (this.view.room?.hostUid === this.uid) this.disconnected.add(remoteUid)
    else if (!this.view.frame?.result) this.fail(null, true)
  }

  private receive(remoteUid: string, round: number, data: unknown) {
    const room = this.view.room
    if (room?.round !== round) return
    if (room.hostUid === this.uid) this.receiveInput(room, remoteUid, data)
    else if (remoteUid === room.hostUid) this.receiveFrame(room, data)
  }

  private receiveInput(room: RoomState, remoteUid: string, data: unknown) {
    const input = room.phase === 'playing' ? readInput(data) : null
    if (input) this.loop?.record(remoteUid, input)
  }

  private receiveFrame(room: RoomState, data: unknown) {
    if (room.phase !== 'playing' && room.phase !== 'connecting') return
    const frame = readFrame(data)
    if (frame && frame.elapsed >= (this.view.frame?.elapsed ?? 0)) this.update({ frame })
  }

  private startIfReady(round: number) {
    const room = this.view.room
    const host = room?.hostUid === this.uid
    if (!room || !host || this.startPending || !this.isCurrent(round, 'connecting')) return
    if (!this.ready(room)) return
    this.startPending = true
    void this.write({ kind: 'play', round }).catch(() => this.peerFailed(round))
  }

  private ready(room: RoomState) {
    const answered = room.signals.every(({ answer }) => answer)
    const open = room.players.every(({ uid }) => uid === this.uid || this.mesh.isOpen(uid))
    return answered && room.signals.length === room.players.length - 1 && open
  }

  private run(room: RoomState) {
    this.loop = new MatchLoop(room.players, {
      forfeited: this.disconnected,
      beforeTick: (frame) => this.dropMissing(frame, room.round),
      onFrame: (frame) => this.broadcast(frame, room.round),
    })
    this.loop.start()
  }

  private dropMissing(frame: ArenaFrame, round: number) {
    const current = this.view.room
    if (current?.round !== round || current.phase !== 'playing') return false
    const seated = new Set(current.players.map(({ uid }) => uid))
    for (const { uid } of frame.players.filter((player) => !seated.has(player.uid))) {
      this.disconnected.add(uid)
    }
    return true
  }

  private broadcast(frame: ArenaFrame, round: number) {
    this.update({ frame })
    this.mesh.broadcast(JSON.stringify(frame), frame.result !== null)
    if (!frame.result) return
    const disconnected = [...this.disconnected]
    void this.write({ kind: 'finish', round, winner: frame.result.winner, disconnected }).catch(
      (error: unknown) => this.fail(error),
    )
  }

  private resetNetwork() {
    this.loop?.stop()
    this.loop = null
    this.mesh.close()
    this.disconnected.clear()
    this.startPending = false
  }
}

export { ArenaSession, initialView }
export type { SessionView, UserAction }
