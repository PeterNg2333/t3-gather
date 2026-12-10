import {
  onChildAdded,
  onChildChanged,
  onChildRemoved,
  onDisconnect,
  onValue,
  ref,
  remove,
  serverTimestamp,
  set,
  type Database,
  type DataSnapshot,
} from 'firebase/database'
import { LIVE_CONFIG } from '@/kernel/constants.ts'
import { RTDB_PATHS } from '@/kernel/firebase/constants.ts'
import type {
  LiveAddress,
  LiveLine,
  LivePort,
  ReceiveLiveRecord,
} from '@/kernel/ports/live.port.ts'
import { SHARED_PATTERNS } from '@/shared/constants.ts'
import type { Dispose, Uid } from '@/shared/types.ts'

const warn = (error: unknown) => console.warn('Live channel write failed', error)

class RtdbLiveLine implements LiveLine {
  private readonly stops = new Set<Dispose>()
  private readonly stopConnection: Dispose
  private armed = false

  constructor(
    private readonly database: Database,
    private readonly path: string,
    private readonly uid: Uid,
  ) {
    this.stopConnection = onValue(ref(database, '.info/connected'), (snapshot) => {
      if (snapshot.val() === true && this.armed)
        onDisconnect(ref(database, `${path}/${uid}`))
          .remove()
          .catch(warn)
    })
  }

  write(payload: string): void {
    const own = ref(this.database, `${this.path}/${this.uid}`)
    if (!this.armed) {
      this.armed = true
      onDisconnect(own).remove().catch(warn)
    }
    set(own, { p: payload, t: serverTimestamp() }).catch(warn)
  }

  watch(receive: ReceiveLiveRecord): Dispose {
    const channel = ref(this.database, this.path)
    const deliver = (snapshot: DataSnapshot) => {
      if (snapshot.key) receive(snapshot.key, snapshot.val() as unknown)
    }
    const listeners = [
      onChildAdded(channel, deliver),
      onChildChanged(channel, deliver),
      onChildRemoved(channel, ({ key }) => key && receive(key, null)),
    ]
    const stop = () => {
      listeners.forEach((listener) => listener())
      this.stops.delete(stop)
    }
    this.stops.add(stop)
    return stop
  }

  async close(): Promise<void> {
    this.stopConnection()
    ;[...this.stops].forEach((stop) => stop())
    if (!this.armed) return
    this.armed = false
    const own = ref(this.database, `${this.path}/${this.uid}`)
    await Promise.all([onDisconnect(own).cancel(), remove(own)])
  }
}

class LiveAdapter implements LivePort {
  constructor(
    private readonly database: Database,
    private readonly uid: Uid,
  ) {}

  open({ gameId, roomId, channelId }: LiveAddress): LiveLine {
    const valid =
      SHARED_PATTERNS.pluginId.test(gameId) &&
      SHARED_PATTERNS.roomId.test(roomId) &&
      LIVE_CONFIG.channelIdPattern.test(channelId)
    if (!valid) throw new Error(`Invalid live channel: ${gameId}/${roomId}/${channelId}`)
    return new RtdbLiveLine(
      this.database,
      `${RTDB_PATHS.live}/${gameId}/${roomId}/${channelId}`,
      this.uid,
    )
  }
}

export { LiveAdapter }
