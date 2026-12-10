import {
  onDisconnect,
  onValue,
  ref,
  remove,
  serverTimestamp,
  set,
  type Database,
} from 'firebase/database'
import { LIVE_CONFIG } from '@/kernel/constants.ts'
import { RTDB_PATHS } from '@/kernel/firebase/constants.ts'
import type { FeedKey, FeedRegistry, Interest } from '@/kernel/ports/feed.port.ts'
import type {
  LiveAddress,
  LiveLine,
  LivePort,
  ReceiveLiveRecord,
} from '@/kernel/ports/live.port.ts'
import { SHARED_PATTERNS } from '@/shared/constants.ts'
import type { Dispose, Uid } from '@/shared/types.ts'

const warn = (error: unknown) => console.warn('Live channel write failed', error)
type LiveRecords = ReadonlyMap<Uid, unknown>

class RtdbLiveLine implements LiveLine {
  private readonly stops = new Set<Dispose>()
  private stopConnection: Dispose | null = null
  private armed = false
  private closed = false

  constructor(
    private readonly database: Database,
    private readonly path: string,
    private readonly uid: Uid,
    private readonly feeds: FeedRegistry,
  ) {}

  write(payload: string): void {
    if (this.closed) return
    const own = ref(this.database, `${this.path}/${this.uid}`)
    if (!this.armed) {
      this.armed = true
      onDisconnect(own).remove().catch(warn)
      this.stopConnection = onValue(ref(this.database, '.info/connected'), (snapshot) => {
        if (!this.closed && snapshot.val() === true && this.armed)
          onDisconnect(own).remove().catch(warn)
      })
    }
    set(own, { p: payload, t: serverTimestamp() }).catch(warn)
  }

  watch(receive: ReceiveLiveRecord, interest: Interest): Dispose {
    if (this.closed) return () => {}
    const key: FeedKey<LiveRecords> = {
      id: `rtdb:live:${this.path}`,
      gate: { hidden: 'grace' },
      open: (deliver, fail) =>
        onValue(
          ref(this.database, this.path),
          (snapshot) => {
            const records = new Map<Uid, unknown>()
            snapshot.forEach((child) => {
              if (child.key) records.set(child.key, child.val() as unknown)
            })
            deliver(records)
          },
          fail,
        ),
    }
    let previous = new Map<Uid, string | undefined>()
    let listening = true
    const detach = this.feeds.watch(
      key,
      interest,
      (records) => {
        if (!listening || this.closed) return
        const current = new Map<Uid, string | undefined>()
        for (const [uid, record] of records) {
          const signature = JSON.stringify(record)
          current.set(uid, signature)
          if (!previous.has(uid) || previous.get(uid) !== signature) receive(uid, record)
        }
        for (const uid of previous.keys()) if (!current.has(uid)) receive(uid, null)
        previous = current
      },
      warn,
    )
    const stop = () => {
      if (!listening) return
      listening = false
      detach()
      this.stops.delete(stop)
    }
    this.stops.add(stop)
    return stop
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    this.stopConnection?.()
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
    private readonly feeds: FeedRegistry,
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
      this.feeds,
    )
  }
}

export { LiveAdapter }
