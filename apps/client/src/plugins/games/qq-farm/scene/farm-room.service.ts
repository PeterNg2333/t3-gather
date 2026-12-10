import { toPartKey, type Dispose, type Interest, type TokenId } from '@/kernel/sdk.ts'
import type { FarmRuntime } from '../farm.sync.ts'
import { FARM_SCHEMA_VERSION } from '../model/constants.ts'
import { farmActionUids, partitionFarmTransition } from '../model/partition-transition.helper.ts'
import { hydrateFarmPart } from '../model/sync.helper.ts'
import type { FarmBoard, FarmPart } from '../model/sync.dto.ts'
import { FARM_TOKEN_IDS } from '../model/tokens.catalog.ts'
import type { FarmAction, FarmActionFeedback, FarmRoomState, PlayerFarm } from '../model/types.ts'
import { friendActionCounts } from '../model/production-view.helper.ts'

interface FarmWatch {
  interest: Interest
  stops: Dispose[]
}

class FarmRoomSync {
  private board: FarmBoard | null = null
  private readonly players = new Map<string, PlayerFarm>()
  private readonly watches = new Map<string, FarmWatch>()
  private readonly probes = new Set<Dispose>()
  private stopBoard: Dispose = () => {}
  private active = false
  private scan = 0
  private ownerId: string
  private visible: ReadonlySet<string> = new Set()

  constructor(
    private readonly runtime: FarmRuntime,
    private readonly receive: (state: FarmRoomState, board: FarmBoard | null) => void,
    private readonly fail: (error: Error) => void,
  ) {
    this.ownerId = runtime.location.playerId ?? runtime.me.uid
  }

  start(): void {
    if (this.active) return
    this.active = true
    this.stopBoard = this.runtime.room.watchBoard(
      (board) => {
        if (!this.active) return
        this.board = board
        this.publish()
      },
      this.fail,
      'detect',
    )
    this.syncWatches()
  }

  follow(ownerId: string, visible: ReadonlySet<string>): void {
    if (ownerId !== this.ownerId) {
      this.scan += 1
      for (const stop of [...this.probes]) stop()
    }
    this.ownerId = ownerId
    this.visible = visible
    this.syncWatches()
  }

  dispose(): void {
    if (!this.active) return
    this.active = false
    this.scan += 1
    this.stopBoard()
    for (const record of this.watches.values()) record.stops.forEach((stop) => stop())
    this.watches.clear()
    for (const stop of [...this.probes]) stop()
    this.probes.clear()
  }

  async transact(action: FarmAction): Promise<FarmActionFeedback | undefined> {
    const uids = farmActionUids(this.runtime.me.uid, action)
    let feedback: FarmActionFeedback | undefined
    await this.runtime.room.transact(
      uids.map(toPartKey),
      (view, turn) => {
        const transition = partitionFarmTransition(view, action, turn)
        feedback = transition.feedback
        return transition.patch
      },
      {
        tokens: uids.flatMap((ownerUid) =>
          Object.values(FARM_TOKEN_IDS).map((tokenId) => ({ ownerUid, tokenId })),
        ),
      },
    )
    return feedback
  }

  async nextActionable(current: string): Promise<string | null> {
    if (!this.active || !this.board) return null
    const uids = Object.entries(this.board.seats)
      .filter(([uid]) => uid !== this.runtime.me.uid)
      .sort(([, first], [, second]) => first - second)
      .map(([uid]) => uid)
    const index = uids.indexOf(current)
    const scan = ++this.scan
    const candidates = [...uids.slice(index + 1), ...uids.slice(0, index + 1)]
    for (const uid of candidates) {
      if (!this.active || scan !== this.scan) return null
      const farm = await this.readFarm(uid)
      if (!this.active || scan !== this.scan) return null
      const seat = this.board?.seats[this.runtime.me.uid]
      if (friendActionCounts(farm ?? undefined, seat, this.runtime.now()).total > 0) return uid
    }
    return null
  }

  private syncWatches(): void {
    if (!this.active) return
    const wanted = new Map<string, Interest>([
      ...[...this.visible].map((uid): [string, Interest] => [uid, 'view']),
      [this.ownerId, 'view'],
      [this.runtime.me.uid, 'focus'],
    ])
    let removed = false
    for (const [uid, record] of this.watches) {
      if (wanted.get(uid) === record.interest) continue
      this.watches.delete(uid)
      record.stops.forEach((stop) => stop())
      if (!wanted.has(uid) && this.players.delete(uid)) removed = true
    }
    if (removed) this.publish()
    for (const [uid, interest] of wanted) {
      if (this.watches.has(uid)) continue
      const record: FarmWatch = { interest, stops: [] }
      this.watches.set(uid, record)
      const stop = this.watchFarm(
        uid,
        interest,
        (farm) => {
          if (!this.active || this.watches.get(uid) !== record) return
          if (farm) this.players.set(uid, farm)
          else this.players.delete(uid)
          this.publish()
        },
        this.fail,
      )
      if (this.watches.get(uid) === record) record.stops.push(stop)
      else stop()
    }
  }

  private watchFarm(
    uid: string,
    interest: Interest,
    receive: (farm: PlayerFarm | null) => void,
    fail: (error: Error) => void,
  ): Dispose {
    let active = true
    let part: FarmPart | null | undefined
    const balances = new Map<TokenId, number | null>()
    const publish = () => {
      if (!active || part === undefined) return
      if (part === null) return receive(null)
      const coins = balances.get(FARM_TOKEN_IDS.coins)
      const vouchers = balances.get(FARM_TOKEN_IDS.vouchers)
      if (coins === null || coins === undefined || vouchers === null || vouchers === undefined)
        return
      try {
        receive(
          hydrateFarmPart(part, {
            [FARM_TOKEN_IDS.coins]: coins,
            [FARM_TOKEN_IDS.vouchers]: vouchers,
          }),
        )
      } catch (error) {
        fail(error instanceof Error ? error : new Error('Farm data could not be loaded.'))
      }
    }
    const stops = [
      this.runtime.room.watchPart(
        toPartKey(uid),
        (next) => {
          part = next
          publish()
        },
        fail,
        interest,
      ),
      ...Object.values(FARM_TOKEN_IDS).map((tokenId) =>
        this.runtime.room.watchBalance(
          uid,
          tokenId,
          (value) => {
            balances.set(tokenId, value)
            publish()
          },
          fail,
          interest,
        ),
      ),
    ]
    return () => {
      active = false
      stops.forEach((stop) => stop())
    }
  }

  private readFarm(uid: string): Promise<PlayerFarm | null> {
    return new Promise((resolve, reject) => {
      let stop: Dispose | null = null
      let settled = false
      const close = () => {
        stop?.()
        this.probes.delete(cancel)
      }
      const finish = (farm: PlayerFarm | null) => {
        if (settled) return
        settled = true
        close()
        resolve(farm)
      }
      const failed = (error: Error) => {
        if (settled) return
        settled = true
        close()
        reject(error)
      }
      const cancel = () => finish(null)
      this.probes.add(cancel)
      stop = this.watchFarm(uid, 'view', finish, failed)
      if (settled) close()
    })
  }

  private publish(): void {
    if (this.active)
      this.receive(
        { schemaVersion: FARM_SCHEMA_VERSION, players: Object.fromEntries(this.players) },
        this.board,
      )
  }
}

export { FarmRoomSync }
