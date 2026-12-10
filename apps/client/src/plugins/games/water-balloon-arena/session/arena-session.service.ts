import type { Dispose, GameRoom, PeerLink, PeerOptions, PeerSession } from '@/kernel/sdk.ts'
import {
  readFrame,
  readInput,
  readRoom,
  type ArenaFrame,
  type Input,
  type RoomState,
} from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import { DIRECT_GRACE_MS } from '@/plugins/games/water-balloon-arena/model/constants.ts'
import {
  changeRoom,
  type RoomAction,
} from '@/plugins/games/water-balloon-arena/model/room.reducer.ts'
import { MatchLoop } from './match-loop.service.ts'

interface SessionView {
  room: RoomState | null
  frame: ArenaFrame | null
  loading: boolean
  busy: boolean
  error: string
  connectionError: boolean
}

type UserAction = 'join' | 'start' | 'leave' | 'reopen' | 'cancel'

type OpenPeer = (round: number, options: PeerOptions) => PeerSession | null

interface ActivePeer {
  round: number
  session: PeerSession
  stops: Dispose[]
  graceOver: boolean
  grace: ReturnType<typeof setTimeout>
}

const initialView: SessionView = {
  room: null,
  frame: null,
  loading: true,
  busy: false,
  error: '',
  connectionError: false,
}

const openSafely = (open: OpenPeer, round: number, options: PeerOptions) => {
  try {
    return open(round, options)
  } catch (error) {
    console.warn('Arena peer session could not open', error)
    return null
  }
}

class ArenaSession {
  private readonly stop: Dispose
  private view = initialView
  private disposed = false
  private startPending = false
  private loop: MatchLoop | null = null
  private peer: ActivePeer | null = null
  private readonly disconnected = new Set<string>()

  constructor(
    private readonly room: GameRoom<unknown>,
    private readonly uid: string,
    private readonly publish: (view: SessionView) => void,
    private readonly openPeer: OpenPeer,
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

  async act(kind: UserAction): Promise<boolean> {
    if (this.view.busy || this.disposed) return false
    const round = this.view.room?.round ?? 0
    this.update({ busy: true, error: '' })
    try {
      await this.write(kind === 'join' ? { kind } : { kind: actionOf(kind), round })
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
    if (room?.phase !== 'playing' || this.view.frame?.result || !room.hostUid) return
    if (room.hostUid === this.uid) this.loop?.record(this.uid, input)
    else this.peer?.session.send(room.hostUid, JSON.stringify(input))
  }

  dispose() {
    this.disposed = true
    this.stop()
    this.resetNetwork()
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
    else if (!this.connect(room, hostUid)) this.fail(null, true)
    else this.startIfReady(room.round)
  }

  private connect(room: RoomState, hostUid: string) {
    if (this.peer?.round === room.round) return true
    const members = room.players.map(({ uid }) => uid)
    const session = openSafely(this.openPeer, room.round, { host: hostUid, members })
    if (!session) return false
    const round = room.round
    const peer: ActivePeer = {
      round,
      session,
      graceOver: false,
      grace: setTimeout(() => {
        peer.graceOver = true
        this.startIfReady(round)
      }, DIRECT_GRACE_MS),
      stops: [],
    }
    this.peer = peer
    peer.stops.push(
      session.watchLinks((remoteUid, link) => this.linkChanged(remoteUid, round, link)),
      session.watch((remoteUid, data) => this.receive(remoteUid, round, data)),
    )
    return true
  }

  private syncPlaying(room: RoomState) {
    if (this.peer?.round !== room.round) this.fail(null, true)
    else if (this.uid === room.hostUid && !this.loop && !this.view.frame?.result) this.run(room)
  }

  private isCurrent(round: number, phase: RoomState['phase']) {
    return !this.disposed && this.view.room?.round === round && this.view.room.phase === phase
  }

  private peerFailed(round: number) {
    if (this.isCurrent(round, 'connecting')) this.fail(null, true)
  }

  private linkChanged(remoteUid: string, round: number, link: PeerLink) {
    if (link.open) this.startIfReady(round)
    else this.peerClosed(remoteUid, round)
  }

  private peerClosed(remoteUid: string, round: number) {
    if (!this.isCurrent(round, 'playing')) this.peerFailed(round)
    else if (this.view.room?.hostUid === this.uid) this.disconnected.add(remoteUid)
    else if (!this.view.frame?.result) this.fail(null, true)
  }

  private receive(remoteUid: string, round: number, data: unknown) {
    const room = this.view.room
    if (room?.round !== round || this.peer?.round !== round) return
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
    const peer = this.peer
    if (peer?.round !== room.round) return false
    const links = room.players
      .filter(({ uid }) => uid !== this.uid)
      .map(({ uid }) => peer.session.link(uid))
    if (!links.every(({ open }) => open)) return false
    return peer.graceOver || links.every(({ via }) => via === 'rtc')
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
    this.peer?.session.broadcast(JSON.stringify(frame), frame.result !== null)
    if (!frame.result) return
    const disconnected = [...this.disconnected]
    void this.write({ kind: 'finish', round, winner: frame.result.winner, disconnected }).catch(
      (error: unknown) => this.fail(error),
    )
  }

  private resetNetwork() {
    this.loop?.stop()
    this.loop = null
    const peer = this.peer
    this.peer = null
    if (peer) {
      clearTimeout(peer.grace)
      peer.stops.forEach((stop) => stop())
      peer.session
        .close()
        .catch((error: unknown) => console.warn('Arena peer cleanup failed', error))
    }
    this.disconnected.clear()
    this.startPending = false
  }
}

const actionOf = (kind: Exclude<UserAction, 'join'>) => (kind === 'start' ? 'prepare' : kind)

export { ArenaSession, initialView }
export type { OpenPeer, SessionView, UserAction }
