import { createFarmSnapshot } from '@/plugins/games/qq-farm/farm-snapshot.helper.ts'
import type { Dispose, GameRoom, GameRuntimeContext } from '@/kernel/sdk.ts'
import { applyFarmTransition } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import type { FarmChannel, FarmUiSnapshot } from '@/plugins/games/qq-farm/channel.types.ts'
import { sanitizeRoomId } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { saveFarmLocale } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type {
  FarmAction,
  FarmActionFeedback,
  FarmRoomState,
  FarmTone,
} from '@/plugins/games/qq-farm/model/types.ts'

class FarmSession {
  readonly snapshot: FarmUiSnapshot
  private readonly room: GameRoom<FarmRoomState>
  private readonly cleanups: Dispose[] = []
  private readonly pendingActivity: { activeSince: number; observedAt: number }[] = []
  private lastActiveAt: number | null = null
  private active = false

  constructor(
    readonly runtime: GameRuntimeContext<FarmChannel>,
    private readonly changed: () => void,
    private readonly feedback: (action: FarmAction, result: FarmActionFeedback) => void,
  ) {
    this.snapshot = createFarmSnapshot(runtime)
    this.room = runtime.openRoom<FarmRoomState>(sanitizeRoomId(runtime.location.roomId))
  }

  start(): void {
    if (this.active) return
    this.active = true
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
        },
        (error) => this.setStatus(error.message, 'error'),
      ),
    )
    this.bindChannel()
    this.cleanups.push(
      this.runtime.events.on('t3:activity', ({ active, at }) => {
        const now = this.runtime.now()
        const fresh = Math.abs(now - at) <= 60_000
        if (active && fresh) this.observeActivity(now)
        else this.lastActiveAt = null
      }),
    )
    void this.dispatch({ type: 'join' })
  }

  dispose(): void {
    this.active = false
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
    this.snapshot.busy = true
    this.publish()
    let result: FarmActionFeedback | undefined
    try {
      await this.room.transact((state, turn) => {
        const transition = applyFarmTransition(state, action, turn)
        result = transition.feedback
        return transition.state
      })
      if (this.active && result) this.acceptFeedback(action, result)
    } catch (error) {
      if (!this.active) return
      const message = error instanceof Error ? error.message : 'Farm action failed.'
      this.setStatus(message, 'error')
    } finally {
      this.snapshot.busy = false
      if (this.active) {
        this.publish()
        this.flushActivity()
      }
    }
  }

  private observeActivity(now: number): void {
    const previous = this.lastActiveAt
    this.lastActiveAt = now
    if (previous === null || now - previous > 60_000 || now <= previous) return
    this.pendingActivity.push({ activeSince: previous, observedAt: now })
    this.flushActivity()
  }

  private flushActivity(): void {
    if (this.snapshot.busy) return
    const interval = this.pendingActivity.shift()
    if (interval) void this.dispatch({ type: 't3-heartbeat', ...interval })
  }

  private acceptFeedback(action: FarmAction, result: FarmActionFeedback): void {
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
        this.snapshot.ownerId = ownerId
        const own = ownerId === this.runtime.me.uid
        this.snapshot.selectedTool = own ? 'smart' : 'steal'
        this.setStatus(own ? 'Back on your home farm.' : 'Visiting a teammate’s farm.')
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
