import {
  onChildAdded,
  onChildChanged,
  onChildRemoved,
  onDisconnect,
  ref,
  remove,
  set,
  type Database,
  type DataSnapshot,
} from 'firebase/database'
import { RTDB_PATHS } from '@/kernel/firebase/constants.ts'
import type { ReceiveRelay, RelayChannel, RelayPort } from '@/kernel/ports/relay.port.ts'
import type { Dispose, Uid } from '@/shared/types.ts'

const CHANNEL_ID = /^[a-z][a-z0-9-]{0,63}~[A-Za-z0-9~-]{1,128}$/

const warn = (error: unknown) => console.warn('Relay write failed', error)

class RelayLine implements RelayChannel {
  private readonly targets = new Set<Uid>()
  private readonly stops = new Set<Dispose>()

  constructor(
    private readonly database: Database,
    private readonly path: string,
    private readonly uid: Uid,
  ) {}

  send(to: Uid, message: string): void {
    const target = ref(this.database, `${this.path}/${to}/${this.uid}`)
    if (!this.targets.has(to)) {
      this.targets.add(to)
      onDisconnect(target).remove().catch(warn)
    }
    set(target, message).catch(warn)
  }

  watch(receive: ReceiveRelay): Dispose {
    const inbox = ref(this.database, `${this.path}/${this.uid}`)
    const deliver = (snapshot: DataSnapshot) => {
      const message: unknown = snapshot.val()
      if (snapshot.key && typeof message === 'string') receive(snapshot.key, message)
    }
    const listeners = [
      onChildAdded(inbox, deliver),
      onChildChanged(inbox, deliver),
      onChildRemoved(inbox, ({ key }) => key && receive(key, null)),
    ]
    const stop = () => {
      listeners.forEach((listener) => listener())
      this.stops.delete(stop)
    }
    this.stops.add(stop)
    return stop
  }

  async close(): Promise<void> {
    ;[...this.stops].forEach((stop) => stop())
    const sent = [...this.targets].map((to) => ref(this.database, `${this.path}/${to}/${this.uid}`))
    this.targets.clear()
    await Promise.all([
      ...sent.flatMap((target) => [onDisconnect(target).cancel(), remove(target)]),
      remove(ref(this.database, `${this.path}/${this.uid}`)),
    ])
  }
}

class RelayAdapter implements RelayPort {
  constructor(
    private readonly database: Database,
    private readonly uid: Uid,
  ) {}

  open(channelId: string): RelayChannel {
    if (!CHANNEL_ID.test(channelId)) throw new Error(`Invalid relay channel: ${channelId}`)
    return new RelayLine(this.database, `${RTDB_PATHS.relay}/${channelId}`, this.uid)
  }
}

export { RelayAdapter }
