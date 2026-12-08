import type {
  ArenaFrame,
  Input,
  Seat,
} from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import { advance, createFrame } from '@/plugins/games/water-balloon-arena/model/arena.reducer.ts'
import { FRAME_MS } from '@/plugins/games/water-balloon-arena/model/constants.ts'
import { newSeed } from '@/plugins/games/water-balloon-arena/model/drops.helper.ts'
import { InputBuffer } from './input.helper.ts'

interface LoopHooks {
  beforeTick?: (frame: ArenaFrame, elapsed: number) => boolean
  forfeited?: ReadonlySet<string>
  onFrame: (frame: ArenaFrame) => void
}

class MatchLoop {
  private readonly input = new InputBuffer()
  private timer: ReturnType<typeof setInterval> | null = null
  private frame: ArenaFrame

  constructor(
    seats: readonly Seat[],
    private readonly hooks: LoopHooks,
  ) {
    this.frame = createFrame(seats, newSeed())
  }

  record(uid: string, input: Input) {
    if (!this.frame.result) this.input.record(uid, input)
  }

  start() {
    const start = performance.now()
    const tick = () => {
      const elapsed = Math.round(performance.now() - start)
      if (this.hooks.beforeTick?.(this.frame, elapsed) === false) return
      const controls = this.input.consume(this.frame.players, elapsed)
      this.frame = advance(this.frame, elapsed, controls, this.hooks.forfeited)
      this.hooks.onFrame(this.frame)
      if (this.frame.result) this.stop()
    }
    this.timer = setInterval(tick, FRAME_MS)
    tick()
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.input.clear()
  }
}

export { MatchLoop }
