import { createFarmSnapshot } from '@/plugins/games/qq-farm/farm-snapshot.helper.ts'
import type { Dispose, GameActivityAction, GameRoom, GameRuntimeContext } from '@/kernel/sdk.ts'
import { applyFarmTransition } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import type { FarmChannel, FarmUiSnapshot } from '@/plugins/games/qq-farm/channel.types.ts'
import { sanitizeRoomId } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { saveFarmLocale } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import { T3_TIME_CONFIG } from '@/plugins/games/qq-farm/model/constants.ts'
import type {
  FarmAction,
  FarmActionFeedback,
  FarmRoomState,
  FarmTone,
  T3ActivityInterval,
} from '@/plugins/games/qq-farm/model/types.ts'

const FARM_ACTIVITIES: Partial<Record<FarmAction['type'], GameActivityAction>> = {
  plant: 'plant',
  water: 'water',
  harvest: 'harvest',
  plow: 'care',
  weed: 'care',
  spray: 'care',
  fertilize: 'care',
  'adopt-animal': 'care',
  'feed-cow': 'care',
  'collect-milk': 'harvest',
  'pet-cat': 'care',
  'adopt-dog': 'care',
  'feed-dog': 'care',
  'start-processing': 'process',
  'collect-product': 'harvest',
  fish: 'fish',
  'buy-decoration': 'decorate',
  'visit-farm': 'visit',
  steal: 'harvest',
}

class FarmSession {
  readonly snapshot: FarmUiSnapshot
  private readonly room: GameRoom<FarmRoomState>
  private readonly cleanups: Dispose[] = []
  private readonly pendingActivity: T3ActivityInterval[] = []
  private lastActiveAt: number | null = null
  private lastActivityWriteAt = 0
  private active = false
  private entered = false
  private readonly ownEntry: boolean
  private pendingVisit: string | null = null

  constructor(
    readonly runtime: GameRuntimeContext<FarmChannel>,
    private readonly changed: () => void,
    private readonly feedback: (action: FarmAction, result: FarmActionFeedback) => void,
  ) {
    this.snapshot = createFarmSnapshot(runtime)
    this.ownEntry = this.snapshot.ownerId === runtime.me.uid
    this.pendingVisit = this.snapshot.ownerId === runtime.me.uid ? null : this.snapshot.ownerId
    this.room = runtime.openRoom<FarmRoomState>(sanitizeRoomId(runtime.location.roomId))
  }

  start(): void {
    if (this.active) return
    this.active = true
    this.lastActivityWriteAt = this.runtime.now()
    const timer = setInterval(() => this.flushActivity(), T3_TIME_CONFIG.heartbeatIntervalMs)
    this.cleanups.push(() => clearInterval(timer))
    this.cleanups.push(
      this.room.subscribe(
        (state) => {
          if (!this.active) return
          this.snapshot.roomState = state
          const wasReady = this.snapshot.ready
          this.snapshot.ready = state?.players[this.runtime.me.uid] !== undefined
          if (!wasReady && this.snapshot.ready) {
            this.snapshot.statusMessage = 'Farm ready.'
            this.snapshot.statusTone = 'info'
          }
          this.publish()
          this.flushVisit()
        },
        (error) => this.setStatus(error.message, 'error'),
      ),
    )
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
    await this.dispatch({ type: 'join' })
    if (!this.active) return
    if (this.ownEntry) await this.dispatch({ type: 'enter-farm' })
    if (!this.active) return
    this.entered = true
    this.snapshot.entryReady = true
    this.publish()
    this.flushVisit()
  }

  dispose(): void {
    if (this.active && this.snapshot.ready && this.ownEntry) {
      const action: FarmAction = {
        type: 'leave-farm',
        leftAt: this.runtime.now(),
        seenVisits: this.snapshot.roomState?.players[this.runtime.me.uid]?.social?.visits ?? 0,
      }
      void this.room
        .transact((state, turn) => applyFarmTransition(state, action, turn).state)
        .catch(() => {})
    }
    this.active = false
    this.entered = false
    this.pendingVisit = null
    this.lastActiveAt = null
    this.pendingActivity.length = 0
    this.cleanups.splice(0).forEach((cleanup) => cleanup())
  }

  setStatus(message: string, tone: FarmTone = 'info'): void {
    if (!this.active) return
    this.snapshot.statusMessage = message
    this.snapshot.statusTone = tone
    if (tone === 'error') this.runtime.channel.emit('farm:notice', { message, tone })
    this.publish()
  }

  async dispatch(action: FarmAction): Promise<void> {
    if (!this.active || this.snapshot.busy) return
    const command =
      action.type === 'claim-t3-vouchers' ? { ...action, intervals: this.takeActivity() } : action
    this.snapshot.busy = true
    this.publish()
    let result: FarmActionFeedback | undefined
    try {
      await this.room.transact((state, turn) => {
        const transition = applyFarmTransition(state, command, turn)
        result = transition.feedback
        return transition.state
      })
      this.finishActivityWrite(command, true)
      if (this.active && result) this.acceptFeedback(action, result)
    } catch (error) {
      if (!this.active) return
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
    const appliedTool =
      action.type === 'fertilize'
        ? `fertilize-${action.kind}`
        : action.type === 'plow'
          ? 'shovel'
          : null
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
        if (ownerId !== this.runtime.me.uid) this.snapshot.entrySummary = null
        const own = ownerId === this.runtime.me.uid
        this.snapshot.selectedTool = own ? 'smart' : 'steal'
        this.setStatus(own ? 'Back on your home farm.' : 'Visiting a teammate’s farm.')
        if (changed) this.pendingVisit = own ? null : ownerId
        this.flushVisit()
      }),
      channel.on('farm:dispatch', ({ action }) => {
        void this.dispatch(action)
      }),
    )
  }

  private publish(): void {
    this.runtime.channel.emit('farm:state', { ...this.snapshot })
    this.changed()
  }
}

export { FarmSession }
