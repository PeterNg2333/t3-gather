import { createFarmSnapshot } from '@/plugins/games/qq-farm/farm-snapshot.helper.ts'
import type { Dispose } from '@/kernel/sdk.ts'
import type { FarmRuntime } from '../farm.sync.ts'
import { FarmRoomSync } from './farm-room.service.ts'
import { FARM_ACTIVITIES } from './farm-activity.catalog.ts'
import type { FarmUiSnapshot } from '@/plugins/games/qq-farm/channel.types.ts'
import { saveFarmLocale } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import { T3_TIME_CONFIG } from '@/plugins/games/qq-farm/model/constants.ts'
import type {
  FarmAction,
  FarmActionFeedback,
  FarmTone,
  T3ActivityInterval,
} from '@/plugins/games/qq-farm/model/types.ts'

class FarmSession {
  readonly snapshot: FarmUiSnapshot
  private readonly room: FarmRoomSync
  private readonly visibleFriends = new Map<string, Set<string>>()
  private search = 0
  private readonly cleanups: Dispose[] = []
  private readonly pendingActivity: T3ActivityInterval[] = []
  private lastActiveAt: number | null = null
  private lastActivityWriteAt = 0
  private active = false
  private entered = false
  private left = false
  private readonly ownEntry: boolean
  private pendingVisit: string | null = null

  constructor(
    readonly runtime: FarmRuntime,
    private readonly changed: () => void,
    private readonly feedback: (action: FarmAction, result: FarmActionFeedback) => void,
  ) {
    this.snapshot = createFarmSnapshot(runtime)
    this.ownEntry = this.snapshot.ownerId === runtime.me.uid
    this.pendingVisit = this.snapshot.ownerId === runtime.me.uid ? null : this.snapshot.ownerId
    this.room = new FarmRoomSync(
      runtime,
      (state, board) => {
        if (!this.active) return
        this.snapshot.roomState = state
        this.snapshot.farmSeats = board?.seats ?? null
        const wasReady = this.snapshot.ready
        this.snapshot.ready = state.players[this.runtime.me.uid] !== undefined
        if (!wasReady && this.snapshot.ready) {
          this.snapshot.statusMessage = 'Farm ready.'
          this.snapshot.statusTone = 'info'
        }
        this.publish()
        this.flushVisit()
      },
      (error) => this.setStatus(error.message, 'error'),
    )
  }

  start(): void {
    if (this.active) return
    this.active = true
    this.left = false
    this.cleanups.push(this.runtime.beforeDispose(() => this.leave()))
    this.lastActivityWriteAt = this.runtime.now()
    const timer = setInterval(() => this.flushActivity(), T3_TIME_CONFIG.heartbeatIntervalMs)
    this.cleanups.push(() => clearInterval(timer))
    this.bindChannel()
    this.cleanups.push(
      this.runtime.events.on('t3:activity', ({ active, at }) => {
        const now = this.runtime.now()
        const fresh = Math.abs(now - at) <= T3_TIME_CONFIG.maxActivityGapMs
        if (active && fresh) this.observeActivity(now)
        else this.lastActiveAt = null
      }),
    )
    void this.enter()
  }

  private async enter(): Promise<void> {
    if (!(await this.dispatch({ type: 'join' }))) return
    if (!this.active) return
    this.room.start()
    if (this.ownEntry) await this.dispatch({ type: 'enter-farm' })
    if (!this.active) return
    this.entered = true
    this.snapshot.entryReady = true
    this.publish()
    this.flushVisit()
  }

  markFieldReady(): void {
    if (!this.active || this.snapshot.fieldReady) return
    this.snapshot.fieldReady = true
    this.publish()
  }

  dispose(): void {
    const leave = this.leave()
    if (leave)
      void leave.catch((error: unknown) => console.warn('Farm exit could not be saved', error))
    this.active = false
    this.entered = false
    this.pendingVisit = null
    this.lastActiveAt = null
    this.pendingActivity.length = 0
    this.search += 1
    this.room.dispose()
    this.visibleFriends.clear()
    this.cleanups.splice(0).forEach((cleanup) => cleanup())
  }

  private leave(): Promise<void> | void {
    if (this.left || !this.active || !this.snapshot.ready || !this.ownEntry) return
    this.left = true
    const action: FarmAction = {
      type: 'leave-farm',
      leftAt: this.runtime.now(),
      seenVisits: this.snapshot.roomState?.players[this.runtime.me.uid]?.social?.visits ?? 0,
    }
    return this.room.transact(action).then(() => {})
  }

  setStatus(message: string, tone: FarmTone = 'info'): void {
    if (!this.active) return
    this.snapshot.statusMessage = message
    this.snapshot.statusTone = tone
    if (tone === 'error') this.runtime.channel.emit('farm:notice', { message, tone })
    this.publish()
  }

  async dispatch(action: FarmAction): Promise<boolean> {
    if (!this.active || this.snapshot.busy) return false
    const command =
      action.type === 'claim-t3-vouchers' ? { ...action, intervals: this.takeActivity() } : action
    this.snapshot.busy = true
    this.publish()
    let result: FarmActionFeedback | undefined
    let succeeded = false
    try {
      result = await this.room.transact(command)
      succeeded = true
      this.finishActivityWrite(command, true)
      if (this.active && result) this.acceptFeedback(action, result)
    } catch (error) {
      if (!this.active) return false
      this.finishActivityWrite(command, false)
      const message = error instanceof Error ? error.message : 'Farm action failed.'
      this.setStatus(message, 'error')
    } finally {
      this.snapshot.busy = false
      if (this.active) {
        this.publish()
        this.flushActivity()
        this.flushVisit()
      }
    }
    return succeeded
  }

  private flushVisit(): void {
    const ownerId = this.pendingVisit
    if (
      !this.active ||
      !this.entered ||
      this.snapshot.busy ||
      !ownerId ||
      !this.snapshot.roomState?.players[ownerId]
    )
      return
    this.pendingVisit = null
    void this.dispatch({ type: 'visit-farm', ownerId })
  }

  private finishActivityWrite(action: FarmAction, succeeded: boolean): void {
    if (action.type !== 't3-heartbeat' && action.type !== 'claim-t3-vouchers') return
    const intervals = action.intervals ?? []
    if (succeeded) {
      if (intervals.length > 0) this.lastActivityWriteAt = this.runtime.now()
    } else this.pendingActivity.unshift(...intervals)
  }

  private observeActivity(now: number): void {
    const previous = this.lastActiveAt
    this.lastActiveAt = now
    if (previous === null || now - previous > T3_TIME_CONFIG.maxActivityGapMs || now <= previous)
      return
    const latest = this.pendingActivity.at(-1)
    if (latest?.observedAt === previous) latest.observedAt = now
    else this.pendingActivity.push({ activeSince: previous, observedAt: now })
  }

  private flushActivity(): void {
    if (!this.active || this.snapshot.busy) return
    const now = this.runtime.now()
    if (now - this.lastActivityWriteAt < T3_TIME_CONFIG.heartbeatIntervalMs) return
    const intervals = this.takeActivity()
    if (intervals.length === 0) return
    this.lastActivityWriteAt = now
    void this.dispatch({ type: 't3-heartbeat', intervals })
  }

  private takeActivity(): T3ActivityInterval[] {
    const cutoff = this.runtime.now() - T3_TIME_CONFIG.maxHeartbeatDeltaMs
    return this.pendingActivity
      .splice(0)
      .filter((interval) => interval.observedAt > cutoff)
      .slice(-T3_TIME_CONFIG.maxActivityIntervals)
      .map((interval) => ({ ...interval, activeSince: Math.max(interval.activeSince, cutoff) }))
  }

  private acceptFeedback(action: FarmAction, result: FarmActionFeedback): void {
    const activity = FARM_ACTIVITIES[action.type]
    if (activity && (result.tone === 'success' || action.type === 'visit-farm'))
      this.runtime.actions.activity(activity)
    if (
      result.entrySummary &&
      this.ownEntry &&
      this.snapshot.ownerId === this.runtime.me.uid &&
      this.runtime.entryCount.get() === 1
    )
      this.snapshot.entrySummary = result.entrySummary
    let appliedTool: string | null = null
    if (action.type === 'fertilize') appliedTool = `fertilize-${action.kind}`
    else if (action.type === 'plow') appliedTool = 'shovel'
    if (appliedTool && this.snapshot.selectedTool === appliedTool)
      this.snapshot.selectedTool = 'smart'
    if (!result.silent) {
      this.snapshot.statusMessage = result.message
      this.snapshot.statusTone = result.tone
      this.runtime.channel.emit('farm:feedback', { action, result })
    }
    this.feedback(action, result)
  }

  private bindChannel(): void {
    const channel = this.runtime.channel
    this.cleanups.push(
      channel.on('farm:request-sync', () => this.publish()),
      channel.on('farm:set-locale', ({ locale }) => {
        this.snapshot.locale = locale
        saveFarmLocale(locale)
        this.publish()
      }),
      channel.on('farm:set-tool', ({ tool }) => {
        this.snapshot.selectedTool = tool
        this.publish()
      }),
      channel.on('farm:set-seed', ({ cropId }) => {
        this.snapshot.selectedSeed = cropId
        if (this.snapshot.ownerId === this.runtime.me.uid) this.snapshot.selectedTool = 'plant'
        this.publish()
      }),
      channel.on('farm:set-owner', ({ ownerId }) => {
        const changed = ownerId !== this.snapshot.ownerId
        this.snapshot.ownerId = ownerId
        if (changed) this.search += 1
        this.snapshot.findingFriend = false
        this.followFarms()
        if (ownerId !== this.runtime.me.uid) this.snapshot.entrySummary = null
        const own = ownerId === this.runtime.me.uid
        this.snapshot.selectedTool = own ? 'smart' : 'steal'
        if (changed && this.snapshot.ready)
          this.setStatus(own ? 'Back on your home farm.' : 'Visiting a teammate’s farm.')
        else this.publish()
        if (changed) this.pendingVisit = own ? null : ownerId
        this.flushVisit()
      }),
      channel.on('farm:dispatch', ({ action }) => {
        void this.dispatch(action)
      }),
      channel.on('farm:friend-interest', ({ source, uid, visible }) => {
        const uids = this.visibleFriends.get(source) ?? new Set<string>()
        if (visible) uids.add(uid)
        else uids.delete(uid)
        this.visibleFriends.set(source, uids)
        this.followFarms()
      }),
      channel.on('farm:find-next', () => {
        void this.findNextFriend()
      }),
    )
  }

  private followFarms(): void {
    this.room.follow(
      this.snapshot.ownerId,
      new Set([...this.visibleFriends.values()].flatMap((uids) => [...uids])),
    )
  }

  private async findNextFriend(): Promise<void> {
    if (!this.active || this.snapshot.findingFriend) return
    const search = ++this.search
    this.snapshot.findingFriend = true
    this.publish()
    try {
      const ownerId = await this.room.nextActionable(this.snapshot.ownerId)
      if (this.active && search === this.search)
        this.runtime.channel.emit('farm:next-found', { ownerId })
    } catch (error) {
      if (this.active && search === this.search)
        this.setStatus(
          error instanceof Error ? error.message : 'Could not load friend farms.',
          'error',
        )
    } finally {
      if (this.active && search === this.search) {
        this.snapshot.findingFriend = false
        this.publish()
      }
    }
  }

  private publish(): void {
    this.runtime.channel.emit('farm:state', { ...this.snapshot })
    this.changed()
  }
}

export { FarmSession }
